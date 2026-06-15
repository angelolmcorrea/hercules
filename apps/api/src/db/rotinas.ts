import type { Rotina, RotinaDetalhe, RotinaExercicio, RotinaExercicioInput, RotinaInput } from "@hercules/shared";
import { pool } from "./pool.js";
import { buscarPorId as buscarExercicio } from "./exercicios.js";
import { normalizarReps } from "../lib/reps.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface RotinaRow {
  id: string;
  nome: string;
  posicao: number;
  dia_semana: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

function toRotina(r: RotinaRow): Rotina {
  return {
    id: r.id,
    nome: r.nome,
    posicao: r.posicao,
    diaSemana: r.dia_semana,
    criadoEm: r.criado_em.toISOString(),
    atualizadoEm: r.atualizado_em.toISOString(),
  };
}

const COLS = "id, nome, posicao, dia_semana, criado_em, atualizado_em";

export async function listar(): Promise<Rotina[]> {
  const { rows } = await db().query<RotinaRow>(
    `SELECT ${COLS} FROM rotinas WHERE deleted_at IS NULL ORDER BY posicao, criado_em`,
  );
  return rows.map(toRotina);
}

export async function criar(input: RotinaInput): Promise<Rotina> {
  const { rows } = await db().query<RotinaRow>(
    `INSERT INTO rotinas (id, nome, posicao, dia_semana) VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
    [input.id, input.nome, input.posicao ?? 0, input.diaSemana ?? null],
  );
  return toRotina(rows[0]!);
}

export async function atualizar(id: string, patch: { nome?: string; posicao?: number; diaSemana?: string | null }): Promise<Rotina | null> {
  const { rows } = await db().query<RotinaRow>(
    `UPDATE rotinas
        SET nome = COALESCE($2, nome),
            posicao = COALESCE($3, posicao),
            dia_semana = COALESCE($4, dia_semana),
            atualizado_em = now()
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING ${COLS}`,
    [id, patch.nome ?? null, patch.posicao ?? null, patch.diaSemana ?? null],
  );
  return rows[0] ? toRotina(rows[0]) : null;
}

export async function softDelete(id: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `UPDATE rotinas SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`,
    [id],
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

export async function listarExercicios(rotinaId: string): Promise<RotinaExercicio[]> {
  const { rows } = await db().query<RotinaExercicioRow>(
    `SELECT id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo
       FROM rotina_exercicios WHERE rotina_id = $1 ORDER BY posicao, criado_em`,
    [rotinaId],
  );
  const out: RotinaExercicio[] = [];
  for (const r of rows) {
    const ex = await buscarExercicio(r.exercicio_id);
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
      exercicio: ex,
    });
  }
  return out;
}

export async function buscarComExercicios(id: string): Promise<RotinaDetalhe | null> {
  const { rows } = await db().query<RotinaRow>(
    `SELECT ${COLS} FROM rotinas WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
  if (!rows[0]) return null;
  return { ...toRotina(rows[0]), exercicios: await listarExercicios(id) };
}

export async function adicionarExercicio(rotinaId: string, input: RotinaExercicioInput): Promise<void> {
  await db().query(
    `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [input.id, rotinaId, input.exercicioId, input.posicao ?? 0, input.seriesAlvo ?? null, normalizarReps(input.repsAlvo), input.descansoSeg ?? null, input.pesoAlvo ?? null],
  );
}

export async function atualizarExercicio(
  id: string,
  patch: { posicao?: number; seriesAlvo?: number | null; repsAlvo?: string | null; descansoSeg?: number | null; pesoAlvo?: number | null },
): Promise<boolean> {
  // Atualização dinâmica: só toca nos campos enviados. O editor manda todos
  // (full update, permitindo limpar com null); o treino iniciado manda só
  // descansoSeg (item 2) sem zerar os alvos.
  const sets: string[] = [];
  const vals: unknown[] = [];
  const add = (col: string, val: unknown): void => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
  if (patch.posicao !== undefined) add("posicao", patch.posicao);
  if (patch.seriesAlvo !== undefined) add("series_alvo", patch.seriesAlvo);
  if (patch.repsAlvo !== undefined) add("reps_alvo", normalizarReps(patch.repsAlvo));
  if (patch.descansoSeg !== undefined) add("descanso_seg", patch.descansoSeg);
  if (patch.pesoAlvo !== undefined) add("peso_alvo", patch.pesoAlvo);
  if (sets.length === 0) return true;
  vals.push(id);
  const { rowCount } = await db().query(
    `UPDATE rotina_exercicios SET ${sets.join(", ")} WHERE id = $${vals.length}`,
    vals,
  );
  return (rowCount ?? 0) > 0;
}

export async function removerExercicio(id: string): Promise<boolean> {
  const { rowCount } = await db().query(`DELETE FROM rotina_exercicios WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}
