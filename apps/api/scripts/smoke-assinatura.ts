// Assinatura com o Google simulado: compra, dono, troca de plano, vencimento e queda do Google.
import { check, compra, daqui, db, fim, loja, novaConta, type Conta } from "./apoio-plano.js";
const { atualizarVencidas, esquecerTentativasNoTeste } = await import("../src/db/assinaturas.js");
const { excluirConta } = await import("../src/db/contas.js");

const plano = async (c: Conta) => { esquecerTentativasNoTeste(); return (await c.chamar("GET", "/auth/check")).corpo.plano; };
const enviar = (c: Conta, token: string) => c.chamar("POST", "/assinatura", { token });
const mudar = (t: string, x: object): void => { Object.assign(loja.compras.get(t)!, x); };
const envelhecer = (t: string): Promise<unknown> => db.query(`UPDATE assinaturas SET consultada_em = now() - interval '25 hours' WHERE token = $1`, [t]);
const espera = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

try {
  const a = await novaConta(), b = await novaConta();
  check("sem token => 400", (await a.chamar("POST", "/assinatura", {})).status === 400);
  check("token desconhecido => 422", (await enviar(a, "nada")).status === 422 && !(await plano(a)).completo);

  // compra
  const t = compra(a.playId);
  const r = await enviar(a, t);
  check("compra libera", r.status === 200 && r.corpo.completo && r.corpo.origem === "assinatura" && r.corpo.periodo === "mensal" && r.corpo.renova, r);
  check("e é confirmada ao Google", loja.confirmadas.includes(t));
  check("reenviar não muda nem confirma de novo", (await enviar(a, t)).status === 200 && loja.confirmadas.filter((x) => x === t).length === 1);
  check("a conta sabe o identificador da compra", (await a.chamar("GET", "/auth/check")).corpo.playContaId === a.playId);
  check("outra conta não usa o mesmo token", (await enviar(b, t)).status === 409 && !(await plano(b)).completo);
  const deA = compra(a.playId);
  check("nem uma compra que o Google diz ser de outra", (await enviar(b, deA)).status === 409);

  // confirmação falhou: tenta de novo sozinho
  const c = await novaConta(), tc = compra(c.playId);
  loja.confirmacaoFalha = true;
  check("confirmação falhou: acesso liberado mesmo assim", (await enviar(c, tc)).corpo.completo === true);
  loja.confirmacaoFalha = false;
  await atualizarVencidas(() => {});
  check("a rotina confirma depois", loja.confirmadas.includes(tc));

  // Google fora na compra
  loja.fora = true;
  const d = await novaConta(), td = compra(d.playId);
  const fora = await enviar(d, td);
  check("Google fora na compra: 503 e sem acesso", fora.status === 503 && fora.corpo.motivo === "google-fora" && !(await plano(d)).completo, fora);
  loja.fora = false;
  check("reenvio depois libera", (await enviar(d, td)).corpo.completo === true);

  // pendente
  const e = await novaConta(), te = compra(e.playId, { estado: "pendente", validade: null });
  const pend = await enviar(e, te);
  check("pendente não libera nem confirma", pend.status === 200 && !pend.corpo.completo && pend.corpo.estado === "pendente" && !loja.confirmadas.includes(te), pend);
  mudar(te, { estado: "ativa", validade: daqui(30) });
  check("pagou: libera ao abrir o app", (await plano(e)).completo === true && loja.confirmadas.includes(te));

  // troca de plano
  const anual = compra(a.playId, { plano: "anual", validade: daqui(365), tokenAnterior: t });
  const troca = await enviar(a, anual);
  const velho = await db.query(`SELECT estado FROM assinaturas WHERE token = $1`, [t]);
  check("troca para o anual encerra o mensal", troca.corpo.periodo === "anual" && velho.rows[0].estado === "encerrada", troca);
  const f = await novaConta(), tf = compra(f.playId); await enviar(f, tf);
  await enviar(f, compra(f.playId, { plano: "anual", estado: "pendente", validade: null, tokenAnterior: tf }));
  check("troca pendente não derruba o plano atual", (await plano(f)).completo === true);

  // cancelamento e vencimento
  mudar(tc, { estado: "cancelada", renova: false, validade: daqui(5) }); await envelhecer(tc);
  await atualizarVencidas(() => {});
  const canc = await plano(c);
  check("cancelada vale até a validade", canc.completo && !canc.renova && canc.estado === "cancelada", canc);
  await db.query(`UPDATE assinaturas SET validade = now() - interval '1 hour' WHERE token = $1`, [tc]); mudar(tc, { validade: daqui(-0.05), estado: "encerrada" });
  check("passou da validade: grátis", (await plano(c)).completo === false);

  // renovação
  await db.query(`UPDATE assinaturas SET validade = now() - interval '1 hour' WHERE token = $1`, [td]); mudar(td, { validade: daqui(30) });
  const ren = await plano(d);
  check("renovou: a abertura traz a validade nova", ren.completo && new Date(ren.validade) > daqui(29), ren);

  // Google fora perto do vencimento
  loja.fora = true;
  await db.query(`UPDATE assinaturas SET validade = now() - interval '2 days' WHERE token = $1`, [td]);
  check("Google fora: vale até 3 dias", (await plano(d)).completo === true);
  await db.query(`UPDATE assinaturas SET validade = now() - interval '4 days' WHERE token = $1`, [td]);
  check("depois de 3 dias, não", (await plano(d)).completo === false);
  loja.fora = false;
  check("Google voltou: libera de novo", (await plano(d)).completo === true);

  // estados sem acesso
  for (const estado of ["suspensa", "pausada", "encerrada"] as const) {
    const x = await novaConta(), tx = compra(x.playId); await enviar(x, tx);
    mudar(tx, { estado }); await envelhecer(tx); await atualizarVencidas(() => {});
    const px = await plano(x);
    check(`${estado}: sem acesso`, !px.completo && px.estado === estado, px);
  }
  loja.compras.set(td, "expirada"); await envelhecer(td); await atualizarVencidas(() => {});
  check("Google esqueceu a compra (410): encerra", (await plano(d)).estado === "encerrada");

  // abertura: não consulta à toa
  await plano(f); const antes = loja.consultas; await plano(a); await espera(50);
  check("consulta recente não se repete ao abrir", loja.consultas === antes, loja.consultas - antes);

  // conta excluída
  await db.query(`UPDATE usuarios SET ficha_livre_id = (SELECT id FROM rotinas WHERE usuario_id = $1 LIMIT 1) WHERE id = $1`, [a.id]);
  check("excluir conta com assinatura e ficha escolhida", (await excluirConta(a.id)) === "ok");
  const nova = await novaConta();
  check("a conta nova assume a assinatura", (await enviar(nova, anual)).corpo?.completo === true);
  check("e ninguém mais", (await enviar(b, anual)).status === 409);
  for (let i = 0; i < 10; i++) await enviar(b, "nada");
  check("tentativas seguidas são barradas", (await enviar(b, "nada")).status === 429);
} catch (e) { check("sem exceção", false, String((e as Error).stack)); }
await fim();
