import type { PoolClient } from "pg";
import { EXERCICIOS_LIVRES, MOTIVO_PLANO, assinaturaVale, fichaBloqueada, podeEditarFicha, type Acesso, type EstadoAssinatura, type FichaDoPlano, type Plano, type PlanoPlay } from "@hercules/shared";
import { config } from "../config.js";
import { emTransacao, pool } from "./pool.js";
import { travarConta } from "./treinos.js";

type Consulta = Pick<PoolClient, "query">;
function db(): Consulta {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

// O app reconhece pelo motivo e abre a tela de assinatura. Virar 403: app.ts.
export class RecusaPlano extends Error {
  readonly motivo = MOTIVO_PLANO;
  constructor(mensagem = "disponível na assinatura") { super(mensagem); }
}

export async function obterPlano(usuarioId: string, c: Consulta = db(), agora = new Date()): Promise<Plano & { proprias: number }> {
  const { rows: [u] } = await c.query<{ cortesia: boolean; proprias: number; livre: string | null }>(
    `SELECT u.cortesia,
            (SELECT count(*)::int FROM rotinas r WHERE r.usuario_id = u.id AND r.deleted_at IS NULL AND NOT r.pronta) AS proprias,
            (SELECT r.id FROM rotinas r WHERE r.id = u.ficha_livre_id AND r.usuario_id = u.id AND r.deleted_at IS NULL AND NOT r.pronta) AS livre
       FROM usuarios u WHERE u.id = $1`, [usuarioId]);
  const { rows: assinaturas } = await c.query<{ estado: EstadoAssinatura; validade: Date | null; renova: boolean; plano: PlanoPlay }>(
    `SELECT estado, validade, renova, plano FROM assinaturas WHERE usuario_id = $1 ORDER BY (estado = 'encerrada'), validade DESC NULLS LAST, criado_em DESC`, [usuarioId]);
  const valida = assinaturas.find((a) => assinaturaVale(a, agora));
  const a = valida ?? assinaturas[0];
  const origem = u?.cortesia ? "cortesia" : valida ? "assinatura" : config.cobrancaAtiva ? "gratis" : "cobranca-desligada";
  const completo = origem !== "gratis";
  const proprias = u?.proprias ?? 0, fichaLivreId = u?.livre ?? null;
  return {
    completo, origem, proprias, fichaLivreId,
    validade: a?.validade?.toISOString() ?? null,
    renova: a?.renova ?? false,
    estado: a?.estado ?? null,
    periodo: a?.plano ?? null,
    faltaEscolher: !completo && proprias > 1 && fichaLivreId === null,
  };
}

export async function exigirCompleto(usuarioId: string): Promise<void> {
  if (!(await obterPlano(usuarioId)).completo) throw new RecusaPlano();
}

async function buscarFicha(c: Consulta, usuarioId: string, rotinaId: string): Promise<FichaDoPlano | null> {
  const { rows } = await c.query<FichaDoPlano>(`SELECT id, pronta FROM rotinas WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`, [rotinaId, usuarioId]);
  return rows[0] ?? null;
}

// Ficha pronta editada por quem pode vira própria: conta no limite se a assinatura acabar.
async function tornarPropria(c: Consulta, f: FichaDoPlano): Promise<void> {
  if (f.pronta) await c.query(`UPDATE rotinas SET pronta = false WHERE id = $1`, [f.id]);
}

// Ficha inexistente ou alheia passa: quem chama responde 404.
export async function exigirEdicao(c: Consulta, usuarioId: string, rotinaId: string): Promise<void> {
  const f = await buscarFicha(c, usuarioId, rotinaId);
  if (!f) return;
  if (!podeEditarFicha(await obterPlano(usuarioId, c), f)) throw new RecusaPlano();
  await tornarPropria(c, f);
}
// Dias da semana e ordem na lista: livres na ficha pronta, recusados na bloqueada.
export async function exigirDesbloqueada(c: Consulta, usuarioId: string, rotinaId: string): Promise<void> {
  const f = await buscarFicha(c, usuarioId, rotinaId);
  if (f && fichaBloqueada(await obterPlano(usuarioId, c), f)) throw new RecusaPlano();
}

// Mudar séries ou ordem durante o treino mexe também na ficha. Quem começou o treino com
// acesso completo termina como começou, mas a ficha não muda mais ("so-sessao").
export async function regraDaSessao(c: Consulta, usuarioId: string, sessaoId: string, vinculos: string[]): Promise<"livre" | "so-sessao"> {
  const acesso: Acesso = await obterPlano(usuarioId, c);
  const { rows: [s] } = await c.query<{ rotina_id: string | null }>(`SELECT rotina_id FROM sessoes WHERE id = $1 AND usuario_id = $2`, [sessaoId, usuarioId]);
  const f = s?.rotina_id ? await buscarFicha(c, usuarioId, s.rotina_id) : null;
  if (acesso.completo) {
    if (f) await tornarPropria(c, f);
    return "livre";
  }
  // Vínculo de outra ficha só chega aqui por chamada direta à API.
  const { rows: deFora } = await c.query(`SELECT 1 FROM rotina_exercicios WHERE id = ANY($1::text[]) AND rotina_id IS DISTINCT FROM $2 LIMIT 1`, [vinculos, s?.rotina_id ?? null]);
  if (deFora.length > 0) throw new RecusaPlano();
  if (!f || podeEditarFicha(acesso, f)) return "livre";
  if (!f.pronta) return "so-sessao";
  const { rows: alem } = await c.query(
    `SELECT 1 FROM series_registradas WHERE sessao_id = $1 AND rotina_exercicio_id NOT IN (
       SELECT id FROM rotina_exercicios WHERE rotina_id = $2 ORDER BY posicao, criado_em LIMIT $3) LIMIT 1`, [sessaoId, f.id, EXERCICIOS_LIVRES]);
  if (alem.length === 0) throw new RecusaPlano();
  return "so-sessao";
}

export async function escolherFichaLivre(usuarioId: string, rotinaId: string): Promise<"ok" | "nao-precisa" | "inexistente"> {
  return emTransacao(async (c) => {
    await travarConta(c, usuarioId);
    if (!(await obterPlano(usuarioId, c)).faltaEscolher) return "nao-precisa";
    const f = await buscarFicha(c, usuarioId, rotinaId);
    if (!f || f.pronta) return "inexistente";
    await c.query(`UPDATE usuarios SET ficha_livre_id = $2 WHERE id = $1`, [usuarioId, rotinaId]);
    return "ok";
  });
}
