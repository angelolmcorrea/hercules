import type { PoolClient } from "pg";
import { ulid } from "ulid";
import { proximoNomeTreino, type Rotina, type Treino, type TreinoComFichas } from "@hercules/shared";
import { emTransacao, pool } from "./pool.js";
import { obterPlano } from "./plano.js";
import { COLS as COLS_FICHA, toRotina, type RotinaRow } from "./rotinas.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface TreinoRow { id: string; nome: string; posicao: number; ativo: boolean; criado_em: Date; atualizado_em: Date }
const COLS = "id, nome, posicao, ativo, criado_em, atualizado_em";

function toTreino(r: TreinoRow): Treino {
  return { id: r.id, nome: r.nome, posicao: r.posicao, ativo: r.ativo, criadoEm: r.criado_em.toISOString(), atualizadoEm: r.atualizado_em.toISOString() };
}

// Uma mudança de treinos por vez em cada conta: evita dois ativos ou dois nomes iguais.
export async function travarConta(c: PoolClient, usuarioId: string): Promise<void> {
  await c.query(`SELECT 1 FROM usuarios WHERE id = $1 FOR NO KEY UPDATE`, [usuarioId]);
}

export async function inserirTreino(c: PoolClient, usuarioId: string, t: { id: string; nome: string; posicao: number; ativo: boolean }): Promise<Treino> {
  const { rows } = await c.query<TreinoRow>(
    `INSERT INTO treinos (id, usuario_id, nome, posicao, ativo) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLS}`,
    [t.id, usuarioId, t.nome, t.posicao, t.ativo],
  );
  return toTreino(rows[0]!);
}

// Os apagados contam para o nome e a posição: um nome já usado não volta em outro treino.
async function inserirNoFim(c: PoolClient, usuarioId: string, id: string, nome: string | undefined, ativo: boolean): Promise<Treino> {
  const { rows } = await c.query<{ nome: string; posicao: number }>(`SELECT nome, posicao FROM treinos WHERE usuario_id = $1`, [usuarioId]);
  return inserirTreino(c, usuarioId, {
    id, ativo,
    nome: nome ?? proximoNomeTreino(rows.map((r) => r.nome)),
    posicao: rows.reduce((m, r) => Math.max(m, r.posicao + 1), 0),
  });
}

export async function treinoAtivoOuNovo(c: PoolClient, usuarioId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>(`SELECT id FROM treinos WHERE usuario_id = $1 AND ativo`, [usuarioId]);
  return rows[0]?.id ?? (await inserirNoFim(c, usuarioId, ulid(), undefined, true)).id;
}

export async function listar(usuarioId: string): Promise<TreinoComFichas[]> {
  const [acesso, treinos, fichas] = await Promise.all([
    obterPlano(usuarioId),
    db().query<TreinoRow>(`SELECT ${COLS} FROM treinos WHERE usuario_id = $1 AND deleted_at IS NULL ORDER BY posicao, criado_em`, [usuarioId]),
    db().query<RotinaRow>(`SELECT ${COLS_FICHA} FROM rotinas WHERE usuario_id = $1 AND deleted_at IS NULL ORDER BY posicao, criado_em`, [usuarioId]),
  ]);
  const porTreino = new Map<string, Rotina[]>(treinos.rows.map((t) => [t.id, []]));
  for (const f of fichas.rows) porTreino.get(f.treino_id)?.push(toRotina(f, acesso));
  return treinos.rows.map((t) => ({ ...toTreino(t), fichas: porTreino.get(t.id)! }));
}

// O primeiro treino da conta nasce ativo; os outros esperam a pessoa ativar.
export async function criar(usuarioId: string, id: string, nome?: string): Promise<Treino> {
  return emTransacao(async (c) => {
    await travarConta(c, usuarioId);
    const vivos = await c.query(`SELECT 1 FROM treinos WHERE usuario_id = $1 AND deleted_at IS NULL LIMIT 1`, [usuarioId]);
    return inserirNoFim(c, usuarioId, id, nome, vivos.rowCount === 0);
  });
}

export async function renomear(usuarioId: string, id: string, nome: string): Promise<Treino | null> {
  const { rows } = await db().query<TreinoRow>(
    `UPDATE treinos SET nome = $3, atualizado_em = now() WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL RETURNING ${COLS}`,
    [id, usuarioId, nome],
  );
  return rows[0] ? toTreino(rows[0]) : null;
}

export async function ativar(usuarioId: string, id: string): Promise<Treino | null> {
  return emTransacao(async (c) => {
    await travarConta(c, usuarioId);
    const alvo = await c.query(`SELECT 1 FROM treinos WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`, [id, usuarioId]);
    if (alvo.rowCount === 0) return null;
    await c.query(`UPDATE treinos SET ativo = false, atualizado_em = now() WHERE usuario_id = $1 AND ativo AND id <> $2`, [usuarioId, id]);
    const { rows } = await c.query<TreinoRow>(`UPDATE treinos SET ativo = true, atualizado_em = now() WHERE id = $1 RETURNING ${COLS}`, [id]);
    return toTreino(rows[0]!);
  });
}

// Leva as fichas junto. O histórico fica: as sessões guardam o nome da ficha.
export async function apagar(usuarioId: string, id: string): Promise<"ok" | "ativo" | "inexistente"> {
  return emTransacao(async (c) => {
    await travarConta(c, usuarioId);
    const { rows } = await c.query<{ ativo: boolean }>(`SELECT ativo FROM treinos WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`, [id, usuarioId]);
    if (!rows[0]) return "inexistente";
    if (rows[0].ativo) return "ativo";
    await c.query(`UPDATE rotinas SET deleted_at = now() WHERE treino_id = $1 AND deleted_at IS NULL`, [id]);
    await c.query(`UPDATE treinos SET deleted_at = now() WHERE id = $1`, [id]);
    return "ok";
  });
}
