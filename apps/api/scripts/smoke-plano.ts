// Limites do plano grátis em cada rota, chamando a API direto.
import { ulid } from "ulid";
import { cfg, check, compra, daqui, db, fim, loja, novaConta, type Conta, type Resposta } from "./apoio-plano.js";

const recusou = (r: Resposta): boolean => r.status === 403 && r.corpo?.motivo === "plano";
type F = { id: string; nome: string; pronta: boolean; bloqueada: boolean };
const fichas = async (c: Conta): Promise<F[]> => (await c.chamar("GET", "/treinos")).corpo.flatMap((t: { fichas: F[] }) => t.fichas);
const detalhe = async (c: Conta, id: string) => (await c.chamar("GET", `/rotinas/${id}`)).corpo;
const plano = async (c: Conta) => (await c.chamar("GET", "/auth/check")).corpo.plano;
const exLivre = (await db.query<{ id: string }>(`SELECT id FROM exercicios ORDER BY id LIMIT 1`)).rows[0]!.id;
const novoEx = () => ({ id: ulid(), exercicioId: exLivre });
const assinar = async (c: Conta) => { const t = compra(c.playId); check("assinou", (await c.chamar("POST", "/assinatura", { token: t })).status === 200); return t; };
const vencer = async (c: Conta) => { await db.query(`UPDATE assinaturas SET estado = 'encerrada', validade = now() - interval '9 days' WHERE usuario_id = $1`, [c.id]); };

try {
  // --- grátis, fichas prontas ---
  const g = await novaConta(3);
  const p = await plano(g);
  check("conta nova é grátis", p.completo === false && p.origem === "gratis" && p.faltaEscolher === false, p);
  const f = (await fichas(g)).find((x) => x.pronta)!;
  const d = await detalhe(g, f.id);
  check("ficha pronta: só os 2 primeiros exercícios liberados", d.exercicios.length > 3 && d.exercicios.map((e: any) => e.bloqueado).join() === d.exercicios.map((_: any, i: number) => i >= 2).join());
  const [v0, v1, v2] = d.exercicios.map((e: any) => e.id);
  const ordem = d.exercicios.map((e: any) => e.id).reverse();
  for (const [nome, r] of [
    ["renomear", await g.chamar("PATCH", `/rotinas/${f.id}`, { nome: "Minha" })],
    ["renomear junto com dias", await g.chamar("PATCH", `/rotinas/${f.id}`, { nome: "Minha", diasSemana: [1] })],
    ["acrescentar exercício", await g.chamar("POST", `/rotinas/${f.id}/exercicios`, novoEx())],
    ["mudar prescrição", await g.chamar("PATCH", `/rotina-exercicios/${v0}`, { series: [{ repsAlvo: "5", pesoAlvo: 10 }] })],
    ["mudar posição do exercício", await g.chamar("PATCH", `/rotina-exercicios/${v2}`, { posicao: 0 })],
    ["remover exercício", await g.chamar("DELETE", `/rotina-exercicios/${v0}`)],
    ["reordenar", await g.chamar("PATCH", `/rotinas/${f.id}/ordem`, { ordem })],
  ] as const) check(`grátis não pode ${nome} na ficha pronta`, recusou(r), r);
  check("nada mudou na ficha", JSON.stringify(await detalhe(g, f.id)) === JSON.stringify(d));
  check("pode mudar os dias", (await g.chamar("PATCH", `/rotinas/${f.id}`, { diasSemana: [2, 4] })).corpo?.diasSemana?.join() === "2,4");
  check("mudar os dias não a torna própria", (await detalhe(g, f.id)).pronta === true);

  // --- grátis, treino ---
  const s = (await g.chamar("POST", "/sessoes", { id: ulid(), rotinaId: f.id })).corpo;
  check("treino começa só com os 2", s.exercicios.map((e: any) => e.rotinaExercicioId).join() === [v0, v1].join(), s.exercicios?.length);
  const serie = s.exercicios[0].series[0];
  check("registrar carga funciona", (await g.chamar("PATCH", `/series/${serie.id}`, { peso: 20, reps: 10, concluida: true })).status === 204);
  check("a ficha lembra a carga", (await detalhe(g, f.id)).exercicios[0].series[0].pesoAlvo === 20);
  const nova = (re: string) => ({ serieId: ulid(), rotinaExercicioId: re, exercicioId: s.exercicios[0].exercicioId, exercicioNome: "x", repsAlvo: "12", peso: null });
  for (const [nome, r] of [
    ["acrescentar série", await g.chamar("POST", `/sessoes/${s.id}/series`, nova(v0))],
    ["abrir exercício bloqueado por série", await g.chamar("POST", `/sessoes/${s.id}/series`, nova(v2))],
    ["remover série", await g.chamar("DELETE", `/sessoes/${s.id}/series/${serie.id}`)],
    ["acrescentar exercício", await g.chamar("POST", `/sessoes/${s.id}/exercicios`, { rotinaExercicioId: ulid(), exercicioId: exLivre })],
    ["reordenar", await g.chamar("PATCH", `/sessoes/${s.id}/ordem`, { ordem: [v1, v0] })],
  ] as const) check(`no treino, grátis não pode ${nome}`, recusou(r), r);
  check("remover série que não existe segue sem erro", (await g.chamar("DELETE", `/sessoes/${s.id}/series/nada`)).status === 200);
  check("concluir", (await g.chamar("POST", `/sessoes/${s.id}/concluir`)).status === 200);
  const h = await g.chamar("POST", "/sessoes/historico", { id: ulid(), rotinaId: f.id, data: "2026-12-01T12:00:00.000Z" });
  check("treino passado só com os 2", h.status === 201 && h.corpo.exercicios.length === 2, h.corpo?.exercicios?.length);
  check("gráficos recusados", recusou(await g.chamar("GET", `/exercicios/${exLivre}/evolucao`)) && recusou(await g.chamar("GET", `/exercicios/${exLivre}/historico`)));
  for (const u of ["/sessoes", "/corridas", "/cargas-recentes", "/exercicios", "/rotinas"]) check(`livre no grátis: ${u}`, (await g.chamar("GET", u)).status === 200);

  // --- grátis, ficha própria ---
  const minha = ulid(), outra = ulid();
  const dupla = await Promise.all([minha, outra].map((id) => g.chamar("POST", "/rotinas", { id, nome: "Minha" })));
  check("duas ao mesmo tempo: só uma entra", dupla.map((r) => r.status).sort().join() === "201,403", dupla);
  const propria = dupla[0]!.status === 201 ? minha : outra;
  const t2 = ulid(); await g.chamar("POST", "/treinos", { id: t2 });
  check("a segunda é recusada em qualquer treino", recusou(await g.chamar("POST", "/rotinas", { id: ulid(), nome: "x", treinoId: t2 })));
  for (let i = 0; i < 5; i++) await g.chamar("POST", `/rotinas/${propria}/exercicios`, { ...novoEx(), posicao: i });
  const dp = await detalhe(g, propria);
  check("ficha própria sem limite de exercícios", dp.exercicios.length === 5 && dp.exercicios.every((e: any) => !e.bloqueado) && !dp.bloqueada, dp.exercicios.length);
  check("própria: renomear, mudar série e reordenar", (await g.chamar("PATCH", `/rotinas/${propria}`, { nome: "Nova" })).status === 200
    && (await g.chamar("PATCH", `/rotina-exercicios/${dp.exercicios[0].id}`, { series: [{ repsAlvo: "5", pesoAlvo: 10 }] })).status === 204
    && (await g.chamar("PATCH", `/rotinas/${propria}/ordem`, { ordem: dp.exercicios.map((e: any) => e.id).reverse() })).status === 204);
  const sp = (await g.chamar("POST", "/sessoes", { id: ulid(), rotinaId: propria })).corpo;
  const reP = sp.exercicios[0].rotinaExercicioId;
  check("treino da própria aceita série e exercício", (await g.chamar("POST", `/sessoes/${sp.id}/series`, { ...nova(reP), exercicioId: exLivre })).status === 200
    && (await g.chamar("POST", `/sessoes/${sp.id}/exercicios`, { rotinaExercicioId: ulid(), exercicioId: exLivre })).status === 200);
  const antes = JSON.stringify(await detalhe(g, f.id));
  check("não mexe na ficha pronta pelo treino da própria", recusou(await g.chamar("POST", `/sessoes/${sp.id}/series`, nova(v0))) && JSON.stringify(await detalhe(g, f.id)) === antes);
  check("apagar a própria libera criar outra", (await g.chamar("DELETE", `/rotinas/${propria}`)).status === 204 && (await g.chamar("POST", "/rotinas", { id: ulid(), nome: "De novo" })).status === 201);

  // --- assinante ---
  const a = await novaConta(3);
  await assinar(a);
  const fa = (await fichas(a)).filter((x) => x.pronta), [pa, pb] = fa as [F, F];
  const da = await detalhe(a, pa.id);
  check("assinante vê tudo liberado", da.exercicios.every((e: any) => !e.bloqueado));
  check("dias não mudam a origem da ficha", (await a.chamar("PATCH", `/rotinas/${pa.id}`, { diasSemana: [1] })).corpo.pronta === true);
  check("editar torna própria", (await a.chamar("PATCH", `/rotinas/${pa.id}`, { nome: "Editada" })).corpo.pronta === false);
  const sa = (await a.chamar("POST", "/sessoes", { id: ulid(), rotinaId: pb.id })).corpo;
  check("treino do assinante completo", sa.exercicios.length === (await detalhe(a, pb.id)).exercicios.length);
  check("gráficos abertos", (await a.chamar("GET", `/exercicios/${exLivre}/evolucao`)).status === 200);
  const c1 = ulid(); check("assinante cria várias", (await a.chamar("POST", "/rotinas", { id: c1, nome: "Extra" })).status === 201 && (await a.chamar("POST", "/rotinas", { id: ulid(), nome: "Extra 2" })).status === 201);

  // --- venceu com treino em andamento na ficha pronta ---
  await vencer(a);
  const pb0 = JSON.stringify(await detalhe(a, pb.id));
  const viva = (await a.chamar("GET", "/sessao-ativa")).corpo;
  check("treino em andamento segue inteiro", viva.exercicios.length === sa.exercicios.length);
  const alem = viva.exercicios[3];
  check("e aceita série, sem mexer na ficha", (await a.chamar("POST", `/sessoes/${sa.id}/series`, { ...nova(alem.rotinaExercicioId), exercicioId: alem.exercicioId })).status === 200 && JSON.stringify(await detalhe(a, pb.id)) === pb0);
  check("reordenar no treino também não mexe na ficha", (await a.chamar("PATCH", `/sessoes/${sa.id}/ordem`, { ordem: viva.exercicios.map((e: any) => e.rotinaExercicioId).reverse() })).status === 200 && JSON.stringify(await detalhe(a, pb.id)) === pb0);
  check("e pode concluir", (await a.chamar("POST", `/sessoes/${sa.id}/concluir`)).status === 200);

  // --- escolha da ficha ---
  check("falta escolher", (await plano(a)).faltaEscolher === true);
  const proprias = (await fichas(a)).filter((x) => !x.pronta);
  check("todas as próprias bloqueadas", proprias.length === 3 && proprias.every((x) => x.bloqueada), proprias);
  check("bloqueada não treina, não registra e não edita", recusou(await a.chamar("POST", "/sessoes", { id: ulid(), rotinaId: pa.id }))
    && recusou(await a.chamar("POST", "/sessoes/historico", { id: ulid(), rotinaId: pa.id, data: "2026-12-01T12:00:00.000Z" }))
    && recusou(await a.chamar("PATCH", `/rotinas/${pa.id}`, { diasSemana: [3] })) && recusou(await a.chamar("DELETE", `/rotina-exercicios/${da.exercicios[0].id}`)));
  check("bloqueada pode ser vista", (await detalhe(a, pa.id)).bloqueada === true);
  check("não escolhe ficha pronta nem de outra conta", (await a.chamar("POST", "/assinatura/ficha-livre", { rotinaId: pb.id })).status === 404 && (await g.chamar("POST", "/assinatura/ficha-livre", { rotinaId: pa.id })).status === 409);
  const esc = await a.chamar("POST", "/assinatura/ficha-livre", { rotinaId: pa.id });
  check("escolhe uma", esc.status === 200 && esc.corpo.fichaLivreId === pa.id && esc.corpo.faltaEscolher === false, esc);
  check("a escolha é fixa", (await a.chamar("POST", "/assinatura/ficha-livre", { rotinaId: c1 })).status === 409);
  check("só ela fica livre", (await fichas(a)).filter((x) => !x.pronta).map((x) => x.id === pa.id ? !x.bloqueada : x.bloqueada).every(Boolean));
  check("e treina", (await a.chamar("POST", "/sessoes", { id: ulid(), rotinaId: pa.id })).status === 201);
  check("apagar uma bloqueada pode", (await a.chamar("DELETE", `/rotinas/${proprias.find((x) => x.id !== pa.id && x.id !== c1)!.id}`)).status === 204);
  await assinar(a);
  const volta = await plano(a);
  check("voltou a assinar: tudo livre e escolha limpa", volta.completo && volta.fichaLivreId === null && (await fichas(a)).every((x) => !x.bloqueada), volta);
  await vencer(a);
  check("venceu de novo: escolhe de novo", (await plano(a)).faltaEscolher === true);
  await a.chamar("DELETE", `/rotinas/${c1}`);
  check("sobrou uma só: ela é a livre", (await plano(a)).faltaEscolher === false && (await fichas(a)).filter((x) => !x.pronta).every((x) => !x.bloqueada));

  // --- treino offline ---
  const o = (await detalhe(g, f.id)).exercicios;
  const offline = await g.chamar("PUT", `/sessoes/${ulid()}`, { rotinaId: f.id, rotinaNome: f.nome, series: o.map((e: any, i: number) => ({ id: ulid(), rotinaExercicioId: e.id, exercicioId: e.exercicioId, exercicioNome: "x", posicaoEx: i, numSerie: 1, repsAlvo: "12", peso: null, reps: null })) });
  check("treino offline completo é aceito", offline.status === 200 && offline.corpo.exercicios.length === o.length, offline);

  // --- quem não tem limite ---
  const c = await novaConta(3); await db.query(`UPDATE usuarios SET cortesia = true WHERE id = $1`, [c.id]);
  const semLimite = async (x: Conta, nome: string, origem: string) => {
    const y = (await fichas(x)).find((z) => z.pronta)!;
    check(`${nome}: tudo liberado`, (await plano(x)).origem === origem && (await detalhe(x, y.id)).exercicios.every((e: any) => !e.bloqueado)
      && (await x.chamar("GET", `/exercicios/${exLivre}/evolucao`)).status === 200 && (await x.chamar("PATCH", `/rotinas/${y.id}`, { nome: "z" })).status === 200
      && (await x.chamar("POST", "/rotinas", { id: ulid(), nome: "1" })).status === 201 && (await x.chamar("POST", "/rotinas", { id: ulid(), nome: "2" })).status === 201);
  };
  await semLimite(c, "cortesia", "cortesia");
  const n = await novaConta(3);
  cfg.cobrancaAtiva = false; await semLimite(n, "cobrança desligada", "cobranca-desligada"); cfg.cobrancaAtiva = true;
  check("nenhuma consulta sobrando ao Google", loja.consultas < 10 && daqui(1) > new Date(), loja.consultas);
} catch (e) { check("sem exceção", false, String((e as Error).stack)); }
await fim();
