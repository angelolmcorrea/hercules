import { randomUUID } from "node:crypto";
import { exercicioBloqueado, fichaBloqueada, podeCriarFicha, type Acesso, type Rotina, type RotinaDetalhe, type RotinaExercicio, type RotinaExercicioInput, type RotinaInput, type SerieAlvo } from "@hercules/shared";
import { emTransacao, pool } from "./pool.js";
import { RecusaPlano, exigirDesbloqueada, exigirEdicao, obterPlano } from "./plano.js";
import { travarConta, treinoAtivoOuNovo } from "./treinos.js";
import { buscarPorId as buscarExercicio } from "./exercicios.js";
import { normalizarReps } from "../lib/reps.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

export interface RotinaRow {
  id: string;
  treino_id: string;
  nome: string;
  posicao: number;
  dias_semana: number[];
  pronta: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export function toRotina(r: RotinaRow, acesso: Acesso): Rotina {
  return {
    id: r.id,
    treinoId: r.treino_id,
    nome: r.nome,
    posicao: r.posicao,
    diasSemana: r.dias_semana,
    pronta: r.pronta,
    bloqueada: fichaBloqueada(acesso, r),
    criadoEm: r.criado_em.toISOString(),
    atualizadoEm: r.atualizado_em.toISOString(),
  };
}

export const COLS = "id, treino_id, nome, posicao, dias_semana, pronta, criado_em, atualizado_em";

// Só as fichas do treino ativo. Todas, por treino: db/treinos.ts.
export async function listar(usuarioId: string): Promise<Rotina[]> {
  const { rows } = await db().query<RotinaRow>(
    `SELECT ${COLS} FROM rotinas
      WHERE usuario_id = $1 AND deleted_at IS NULL
        AND treino_id = (SELECT id FROM treinos WHERE usuario_id = $1 AND ativo)
      ORDER BY posicao, criado_em`,
    [usuarioId],
  );
  const acesso = await obterPlano(usuarioId);
  return rows.map((r) => toRotina(r, acesso));
}

// Sem `treinoId` (inclusive versões antigas do app), a ficha vai para o treino ativo.
// Null se o treino pedido não existe ou é de outra conta.
export async function criar(usuarioId: string, input: RotinaInput): Promise<Rotina | null> {
  return emTransacao(async (c) => {
    await travarConta(c, usuarioId);
    const acesso = await obterPlano(usuarioId, c);
    if (!podeCriarFicha(acesso)) throw new RecusaPlano("no plano grátis dá para ter 1 ficha sua");
    let treinoId = input.treinoId;
    if (treinoId === undefined) treinoId = await treinoAtivoOuNovo(c, usuarioId);
    else if ((await c.query(`SELECT 1 FROM treinos WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`, [treinoId, usuarioId])).rowCount === 0) return null;
    const { rows } = await c.query<RotinaRow>(
      `INSERT INTO rotinas (id, usuario_id, treino_id, nome, posicao, dias_semana) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLS}`,
      [input.id, usuarioId, treinoId, input.nome, input.posicao ?? 0, input.diasSemana ?? []],
    );
    return toRotina(rows[0]!, acesso);
  });
}

export async function atualizar(usuarioId: string, id: string, patch: { nome?: string; posicao?: number; diasSemana?: number[] }): Promise<Rotina | null> {
  return emTransacao(async (c) => {
    if (patch.nome !== undefined) await exigirEdicao(c, usuarioId, id);
    else await exigirDesbloqueada(c, usuarioId, id);
    const { rows } = await c.query<RotinaRow>(
      `UPDATE rotinas
          SET nome = COALESCE($3, nome),
              posicao = COALESCE($4, posicao),
              dias_semana = COALESCE($5, dias_semana),
              atualizado_em = now()
        WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL
        RETURNING ${COLS}`,
      [id, usuarioId, patch.nome ?? null, patch.posicao ?? null, patch.diasSemana ?? null],
    );
    return rows[0] ? toRotina(rows[0], await obterPlano(usuarioId, c)) : null;
  });
}

export async function softDelete(usuarioId: string, id: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `UPDATE rotinas SET deleted_at = now() WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`,
    [id, usuarioId],
  );
  return (rowCount ?? 0) > 0;
}

interface RotinaExercicioRow {
  id: string;
  rotina_id: string;
  exercicio_id: string;
  posicao: number;
  series_alvo: number | null;
  reps_alvo: string | null;
  descanso_seg: number | null;
  peso_alvo: string | null;
}

interface SerieRow { rotina_exercicio_id: string; num_serie: number; reps_alvo: string | null; peso_alvo: string | null }

async function listarSeries(vinculoIds: string[]): Promise<Map<string, SerieAlvo[]>> {
  const mapa = new Map<string, SerieAlvo[]>();
  if (vinculoIds.length === 0) return mapa;
  const { rows } = await db().query<SerieRow>(
    `SELECT rotina_exercicio_id, num_serie, reps_alvo, peso_alvo
       FROM rotina_exercicio_series
      WHERE rotina_exercicio_id = ANY($1::text[])
      ORDER BY rotina_exercicio_id, num_serie`,
    [vinculoIds],
  );
  for (const r of rows) {
    const lista = mapa.get(r.rotina_exercicio_id) ?? [];
    lista.push({ numSerie: r.num_serie, repsAlvo: r.reps_alvo, pesoAlvo: r.peso_alvo === null ? null : Number(r.peso_alvo) });
    mapa.set(r.rotina_exercicio_id, lista);
  }
  return mapa;
}

export async function listarExercicios(usuarioId: string, ficha: { id: string; pronta: boolean }, acesso: Acesso): Promise<RotinaExercicio[]> {
  const { rows } = await db().query<RotinaExercicioRow>(
    `SELECT id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo
       FROM rotina_exercicios WHERE rotina_id = $1 ORDER BY posicao, criado_em`,
    [ficha.id],
  );
  const ids = rows.map((r) => r.id);
  const seriesPorVinculo = await listarSeries(ids);
  const out: RotinaExercicio[] = [];
  for (const [i, r] of rows.entries()) {
    const ex = await buscarExercicio(usuarioId, r.exercicio_id);
    if (!ex) continue;
    out.push({
      id: r.id,
      rotinaId: r.rotina_id,
      exercicioId: r.exercicio_id,
      posicao: r.posicao,
      seriesAlvo: r.series_alvo,
      repsAlvo: r.reps_alvo,
      descansoSeg: r.descanso_seg,
      pesoAlvo: r.peso_alvo === null ? null : Number(r.peso_alvo),
      series: seriesPorVinculo.get(r.id) ?? [],
      bloqueado: exercicioBloqueado(acesso, ficha, i),
      exercicio: ex,
    });
  }
  return out;
}

export async function buscarComExercicios(usuarioId: string, id: string): Promise<RotinaDetalhe | null> {
  const { rows } = await db().query<RotinaRow>(
    `SELECT ${COLS} FROM rotinas WHERE id = $1 AND usuario_id = $2 AND deleted_at IS NULL`,
    [id, usuarioId],
  );
  if (!rows[0]) return null;
  const acesso = await obterPlano(usuarioId);
  return { ...toRotina(rows[0], acesso), exercicios: await listarExercicios(usuarioId, rows[0], acesso) };
}

type SerieInput = { repsAlvo: string | null; pesoAlvo: number | null };

// 1..12 séries; default 3x reps "12" peso null quando nada veio.
function seriesOuDefault(series: SerieInput[] | undefined): SerieInput[] {
  const base = series && series.length > 0 ? series : [
    { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null },
  ];
  return base.slice(0, 12);
}

// Substitui todas as séries do vínculo (delete + insert), dentro de um client em transação.
async function gravarSeries(client: import("pg").PoolClient, vinculoId: string, series: SerieInput[]): Promise<void> {
  // Lock do exercício pai: serializa o full-replace com o add/remover série do treino
  // (mesma rotina_exercicio_id), evitando colisão de num_serie / series_alvo torto.
  await client.query(`SELECT 1 FROM rotina_exercicios WHERE id = $1 FOR UPDATE`, [vinculoId]);
  await client.query(`DELETE FROM rotina_exercicio_series WHERE rotina_exercicio_id = $1`, [vinculoId]);
  for (let i = 0; i < series.length; i++) {
    await client.query(
      `INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), vinculoId, i + 1, normalizarReps(series[i]!.repsAlvo), series[i]!.pesoAlvo],
    );
  }
  await client.query(`UPDATE rotina_exercicios SET series_alvo = $2 WHERE id = $1`, [vinculoId, series.length]);
}

export async function adicionarExercicio(usuarioId: string, rotinaId: string, input: RotinaExercicioInput): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await exigirEdicao(client, usuarioId, rotinaId);
    const { rowCount } = await client.query(
      `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8
        WHERE EXISTS (SELECT 1 FROM rotinas r WHERE r.id = $2 AND r.usuario_id = $9 AND r.deleted_at IS NULL)`,
      [input.id, rotinaId, input.exercicioId, input.posicao ?? 0, null, normalizarReps(input.repsAlvo), input.descansoSeg ?? null, input.pesoAlvo ?? null, usuarioId],
    );
    if ((rowCount ?? 0) === 0) { await client.query("ROLLBACK"); return false; }
    await gravarSeries(client, input.id, seriesOuDefault(input.series));
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function atualizarExercicio(
  usuarioId: string,
  id: string,
  patch: { posicao?: number; seriesAlvo?: number | null; repsAlvo?: string | null; descansoSeg?: number | null; pesoAlvo?: number | null; series?: SerieInput[] },
): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    // Posse herdada da rotina pai: confere antes de tocar em qualquer coisa.
    const dono = await client.query<{ rotina_id: string }>(
      `SELECT re.rotina_id FROM rotina_exercicios re
         WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)`,
      [id, usuarioId],
    );
    if ((dono.rowCount ?? 0) === 0) { await client.query("ROLLBACK"); return false; }
    await exigirEdicao(client, usuarioId, dono.rows[0]!.rotina_id);

    const sets: string[] = [];
    const vals: unknown[] = [];
    const add = (col: string, val: unknown): void => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    if (patch.posicao !== undefined) add("posicao", patch.posicao);
    if (patch.seriesAlvo !== undefined) add("series_alvo", patch.seriesAlvo);
    if (patch.repsAlvo !== undefined) add("reps_alvo", normalizarReps(patch.repsAlvo));
    if (patch.descansoSeg !== undefined) add("descanso_seg", patch.descansoSeg);
    if (patch.pesoAlvo !== undefined) add("peso_alvo", patch.pesoAlvo);
    if (sets.length > 0) {
      vals.push(id);
      await client.query(`UPDATE rotina_exercicios SET ${sets.join(", ")} WHERE id = $${vals.length}`, vals);
    }
    if (patch.series !== undefined) {
      await gravarSeries(client, id, seriesOuDefault(patch.series)); // sincroniza series_alvo
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function removerExercicio(usuarioId: string, id: string): Promise<boolean> {
  return emTransacao(async (c) => {
    const { rows: [v] } = await c.query<{ rotina_id: string }>(`SELECT rotina_id FROM rotina_exercicios WHERE id = $1`, [id]);
    if (v) await exigirEdicao(c, usuarioId, v.rotina_id);
    const { rowCount } = await c.query(
      `DELETE FROM rotina_exercicios re
        WHERE re.id = $1
          AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)`,
      [id, usuarioId],
    );
    return (rowCount ?? 0) > 0;
  });
}

// Reescreve posicao dos vínculos da rotina segundo `ordem` (lista de ids). Em
// transação; só se a rotina for do usuário e `ordem` contiver exatamente os vínculos.
export async function reordenar(usuarioId: string, rotinaId: string, ordem: string[]): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `SELECT re.id FROM rotina_exercicios re
         JOIN rotinas r ON r.id = re.rotina_id
        WHERE re.rotina_id = $1 AND r.usuario_id = $2 AND r.deleted_at IS NULL`,
      [rotinaId, usuarioId],
    );
    const atuais = rows.map((r) => r.id);
    if (atuais.length !== ordem.length || !atuais.every((id) => ordem.includes(id))) {
      await client.query("ROLLBACK");
      return false;
    }
    await exigirEdicao(client, usuarioId, rotinaId);
    for (let i = 0; i < ordem.length; i++) {
      await client.query(`UPDATE rotina_exercicios SET posicao = $2 WHERE id = $1`, [ordem[i], i]);
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
