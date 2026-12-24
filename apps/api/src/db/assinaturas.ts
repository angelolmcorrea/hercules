import type { PoolClient } from "pg";
import { assinaturaVale } from "@hercules/shared";
import { clientePlay, type ClientePlay, type CompraPlay } from "../lib/play.js";
import { emTransacao, pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}
function play(): ClientePlay {
  const c = clientePlay();
  if (!c) throw new Error("Google Play: sem credencial configurada");
  return c;
}

// False se o token já é de outra conta.
async function gravar(c: PoolClient, usuarioId: string, token: string, k: CompraPlay): Promise<boolean> {
  const r = await c.query(
    `INSERT INTO assinaturas (token, usuario_id, plano, estado, validade, renova, confirmada) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (token) DO UPDATE SET plano = $3, estado = $4, validade = $5, renova = $6,
       confirmada = assinaturas.confirmada OR $7, consultada_em = now()
     WHERE assinaturas.usuario_id = $2`,
    [token, usuarioId, k.plano, k.estado, k.validade, k.renova, k.confirmada]);
  if (r.rowCount === 0) return false;
  // A troca entre mensal e anual substitui a compra anterior. Enquanto a nova está pendente, a antiga vale.
  if (k.tokenAnterior && k.estado !== "pendente") await c.query(`UPDATE assinaturas SET estado = 'encerrada', renova = false WHERE token = $1`, [k.tokenAnterior]);
  // Voltou a assinar: na próxima vez que acabar, escolhe de novo.
  if (assinaturaVale(k, new Date())) await c.query(`UPDATE usuarios SET ficha_livre_id = NULL WHERE id = $1 AND ficha_livre_id IS NOT NULL`, [usuarioId]);
  return true;
}

// Sem isso em 3 dias o Google devolve o dinheiro. Falhou: a próxima consulta tenta de novo.
async function confirmar(token: string, k: CompraPlay): Promise<void> {
  if (k.confirmada || k.estado === "pendente" || k.estado === "encerrada") return;
  await play().confirmar(token);
  await db().query(`UPDATE assinaturas SET confirmada = true WHERE token = $1`, [token]);
}

export async function registrarCompra(usuarioId: string, token: string, aoFalhar: (e: unknown) => void): Promise<"ok" | "invalida" | "outra-conta"> {
  const r = await play().consultar(token);
  if (r.tipo !== "ok") return "invalida";
  const k = r.compra;
  const gravou = await emTransacao(async (c) => {
    if (k.contaId) {
      // Conta excluída não existe mais aqui: outra pode assumir a assinatura.
      const dono = await c.query(`SELECT 1 FROM usuarios WHERE play_conta_id::text = $1 AND id <> $2`, [k.contaId, usuarioId]);
      if (dono.rowCount !== 0) return false;
    }
    return gravar(c, usuarioId, token, k);
  });
  if (!gravou) return "outra-conta";
  await confirmar(token, k).catch(aoFalhar);
  return "ok";
}

interface Linha { token: string; usuario_id: string; validade: Date | null }

async function reconsultar(a: Linha): Promise<void> {
  const r = await play().consultar(a.token);
  if (r.tipo === "ok") {
    await emTransacao((c) => gravar(c, a.usuario_id, a.token, r.compra));
    await confirmar(a.token, r.compra);
  } else if (r.tipo === "expirada") {
    await db().query(`UPDATE assinaturas SET estado = 'encerrada', renova = false, consultada_em = now() WHERE token = $1`, [a.token]);
  } else {
    // Pode ser pacote ou credencial trocados: não tira o acesso na hora, a validade cuida disso.
    throw new Error("Google Play: não reconheceu uma compra já gravada");
  }
}

const tentadas = new Map<string, number>();
const ESPERA_MS = 5 * 60 * 1000;

// Na abertura do app. Só segura a resposta quando a validade passou, porque aí o resultado muda.
export async function atualizarDaConta(usuarioId: string, aoFalhar: (e: unknown) => void): Promise<void> {
  if (!clientePlay()) return;
  const { rows } = await db().query<Linha>(
    `SELECT token, usuario_id, validade FROM assinaturas
      WHERE usuario_id = $1 AND estado <> 'encerrada'
        AND (consultada_em < now() - interval '24 hours' OR validade < now() OR estado = 'pendente' OR NOT confirmada)`, [usuarioId]);
  const agora = Date.now();
  if (tentadas.size > 5000) tentadas.clear();
  await Promise.all(rows.map((a) => {
    if ((tentadas.get(a.token) ?? 0) > agora - ESPERA_MS) return;
    tentadas.set(a.token, agora);
    const feita = reconsultar(a).catch(aoFalhar);
    return a.validade === null || a.validade.getTime() < agora ? feita : undefined;
  }));
}

// Rotina do servidor: cada assinatura é consultada uma vez por dia, mesmo sem abrir o app.
export async function atualizarVencidas(aoFalhar: (e: unknown) => void): Promise<void> {
  if (!clientePlay()) return;
  const { rows } = await db().query<Linha>(
    `SELECT token, usuario_id, validade FROM assinaturas
      WHERE estado <> 'encerrada' AND (consultada_em < now() - interval '24 hours' OR NOT confirmada) ORDER BY consultada_em LIMIT 500`);
  let seguidas = 0;
  for (const a of rows) {
    try { await reconsultar(a); seguidas = 0; } catch (e) {
      aoFalhar(e);
      if (++seguidas >= 5) return; // Google fora: tenta na próxima hora
    }
  }
}
export function esquecerTentativasNoTeste(): void { tentadas.clear(); }
