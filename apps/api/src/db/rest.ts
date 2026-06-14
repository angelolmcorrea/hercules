import { pool } from "./pool.js";
import { enviarParaTodos } from "../lib/web-push.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

export async function agendar(id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  await db().query(
    `INSERT INTO pushes_agendados (id, due_at, titulo, corpo)
     VALUES ($1, now() + make_interval(secs => $2::int), $3, $4)
     ON CONFLICT (id) DO UPDATE
       SET due_at = now() + make_interval(secs => $2::int),
           titulo = EXCLUDED.titulo, corpo = EXCLUDED.corpo, enviado = false`,
    [id, atrasoSeg, titulo, corpo],
  );
}

export async function cancelar(id: string): Promise<void> {
  await db().query(`DELETE FROM pushes_agendados WHERE id = $1`, [id]);
}

export async function enviarVencidos(): Promise<number> {
  const { rows } = await db().query<{ id: string; titulo: string; corpo: string }>(
    `SELECT id, titulo, corpo FROM pushes_agendados
     WHERE enviado = false AND due_at <= now() ORDER BY due_at LIMIT 20`,
  );
  for (const r of rows) {
    await enviarParaTodos(r.titulo, r.corpo);
    await db().query(`UPDATE pushes_agendados SET enviado = true WHERE id = $1`, [r.id]);
  }
  return rows.length;
}
