import type { ConcluirCorridaInput, Corrida, CorridaDetalhe, CorridaPonto } from "@hercules/shared";
import { distanciaTotalM, paceSegPorKm } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface CorridaRow {
  id: string;
  status: "em_andamento" | "concluida";
  iniciada_em: Date;
  concluida_em: Date | null;
  duracao_seg: number;
  distancia_m: string;
  pace_seg_km: number | null;
  notas: string | null;
}

function toCorrida(r: CorridaRow): Corrida {
  return {
    id: r.id,
    status: r.status,
    iniciadaEm: r.iniciada_em.toISOString(),
    concluidaEm: r.concluida_em ? r.concluida_em.toISOString() : null,
    duracaoSeg: r.duracao_seg,
    distanciaM: Number(r.distancia_m),
    paceSegKm: r.pace_seg_km,
    notas: r.notas,
  };
}

const COLS = "id, status, iniciada_em, concluida_em, duracao_seg, distancia_m, pace_seg_km, notas";

async function buscarRow(usuarioId: string, id: string): Promise<CorridaRow | null> {
  const { rows } = await db().query<CorridaRow>(`SELECT ${COLS} FROM corridas WHERE id = $1 AND usuario_id = $2`, [id, usuarioId]);
  return rows[0] ?? null;
}

async function pontosDe(corridaId: string): Promise<CorridaPonto[]> {
  const { rows } = await db().query<{ seq: number; segmento: number; lat: number; lng: number; t_ms: number; elevacao: number | null; accuracy: number | null }>(
    `SELECT seq, segmento, lat, lng, t_ms, elevacao, accuracy FROM corrida_pontos WHERE corrida_id = $1 ORDER BY seq`,
    [corridaId],
  );
  return rows.map((p) => ({ seq: p.seq, segmento: p.segmento, lat: p.lat, lng: p.lng, tMs: p.t_ms, elevacao: p.elevacao, accuracy: p.accuracy }));
}

async function montarDetalhe(row: CorridaRow): Promise<CorridaDetalhe> {
  return { ...toCorrida(row), pontos: await pontosDe(row.id) };
}

// Corrida manual (esteira): cria já concluída com distância/tempo informados (sem
// pontos). O pace é recalculado no backend (fonte da verdade). `dataISO` = início/fim.
export async function criarManual(usuarioId: string, id: string, distanciaM: number, duracaoSeg: number, dataISO: string): Promise<Corrida> {
  const dist = Math.round(distanciaM * 100) / 100;
  const pace = paceSegPorKm(dist, duracaoSeg);
  const { rows } = await db().query<CorridaRow>(
    `INSERT INTO corridas (id, usuario_id, status, iniciada_em, concluida_em, duracao_seg, distancia_m, pace_seg_km)
     VALUES ($1, $2, 'concluida', $3, $3, $4, $5, $6) RETURNING ${COLS}`,
    [id, usuarioId, dataISO, duracaoSeg, dist, pace],
  );
  return toCorrida(rows[0]!);
}

// Inicia uma corrida nova; se já houver uma em andamento do usuário, retoma ela.
export async function iniciar(usuarioId: string, id: string): Promise<CorridaDetalhe> {
  const { rows: ativas } = await db().query<CorridaRow>(`SELECT ${COLS} FROM corridas WHERE status = 'em_andamento' AND usuario_id = $1 LIMIT 1`, [usuarioId]);
  if (ativas[0]) return montarDetalhe(ativas[0]);
  const { rows } = await db().query<CorridaRow>(`INSERT INTO corridas (id, usuario_id) VALUES ($1, $2) RETURNING ${COLS}`, [id, usuarioId]);
  return montarDetalhe(rows[0]!);
}

export async function buscarAtiva(usuarioId: string): Promise<CorridaDetalhe | null> {
  const { rows } = await db().query<CorridaRow>(`SELECT ${COLS} FROM corridas WHERE status = 'em_andamento' AND usuario_id = $1 ORDER BY iniciada_em DESC LIMIT 1`, [usuarioId]);
  return rows[0] ? montarDetalhe(rows[0]) : null;
}

export async function buscar(usuarioId: string, id: string): Promise<CorridaDetalhe | null> {
  const row = await buscarRow(usuarioId, id);
  return row ? montarDetalhe(row) : null;
}

// Conclui: grava o trajeto em lote, recalcula distância (haversine, ignorando gaps
// entre segmentos) e pace a partir dos pontos — o backend é a fonte da verdade.
// Idempotente: regrava os pontos (limpa antes), tolerando retry da fila offline.
export async function concluir(usuarioId: string, id: string, input: ConcluirCorridaInput): Promise<Corrida | null> {
  const row = await buscarRow(usuarioId, id);
  if (!row || row.status !== "em_andamento") return null;

  const pontos = [...input.pontos].sort((a, b) => a.seq - b.seq);
  const distanciaM = Math.round(distanciaTotalM(pontos) * 100) / 100;
  const paceSegKm = paceSegPorKm(distanciaM, input.duracaoSeg);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM corrida_pontos WHERE corrida_id = $1`, [id]);
    for (const p of pontos) {
      await client.query(
        `INSERT INTO corrida_pontos (corrida_id, seq, segmento, lat, lng, t_ms, elevacao, accuracy)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, p.seq, p.segmento ?? 0, p.lat, p.lng, p.tMs, p.elevacao ?? null, p.accuracy ?? null],
      );
    }
    const { rows } = await client.query<CorridaRow>(
      `UPDATE corridas SET status = 'concluida', concluida_em = now(),
              duracao_seg = $2, distancia_m = $3, pace_seg_km = $4, notas = COALESCE($5, notas)
        WHERE id = $1 AND usuario_id = $6 RETURNING ${COLS}`,
      [id, input.duracaoSeg, distanciaM, paceSegKm, input.notas ?? null, usuarioId],
    );
    await client.query("COMMIT");
    return toCorrida(rows[0]!);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listar(usuarioId: string): Promise<Corrida[]> {
  const { rows } = await db().query<CorridaRow>(`SELECT ${COLS} FROM corridas WHERE status = 'concluida' AND usuario_id = $1 ORDER BY concluida_em DESC`, [usuarioId]);
  return rows.map(toCorrida);
}

export async function remover(usuarioId: string, id: string): Promise<boolean> {
  const { rowCount } = await db().query(`DELETE FROM corridas WHERE id = $1 AND usuario_id = $2 AND status = 'concluida'`, [id, usuarioId]);
  return (rowCount ?? 0) > 0;
}

// Descarta a corrida em andamento (cancelar sem salvar).
export async function descartar(usuarioId: string, id: string): Promise<boolean> {
  const { rowCount } = await db().query(`DELETE FROM corridas WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`, [id, usuarioId]);
  return (rowCount ?? 0) > 0;
}
