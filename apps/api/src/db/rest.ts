import { pool } from "./pool.js";
import { enviarParaUsuario } from "../lib/web-push.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

export async function agendar(usuarioId: string, id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  await db().query(
    `INSERT INTO pushes_agendados (id, usuario_id, due_at, titulo, corpo)
     VALUES ($1, $2, now() + make_interval(secs => $3::int), $4, $5)
     ON CONFLICT (id) DO UPDATE
       SET due_at = now() + make_interval(secs => $3::int),
           titulo = EXCLUDED.titulo, corpo = EXCLUDED.corpo, enviado = false
     WHERE pushes_agendados.usuario_id = $2`,
    [id, usuarioId, atrasoSeg, titulo, corpo],
  );
}

export async function cancelar(usuarioId: string, id: string): Promise<void> {
  await db().query(`DELETE FROM pushes_agendados WHERE id = $1 AND usuario_id = $2`, [id, usuarioId]);
}

// Worker: roda fora de request. Cada push agendado já carrega o usuario_id dono,
// então o envio vai só pras inscrições daquele usuário.
export async function enviarVencidos(): Promise<number> {
  const { rows } = await db().query<{ id: string; usuario_id: string; titulo: string; corpo: string }>(
    `SELECT id, usuario_id, titulo, corpo FROM pushes_agendados
     WHERE enviado = false AND due_at <= now() ORDER BY due_at LIMIT 20`,
  );
  for (const r of rows) {
    await enviarParaUsuario(r.usuario_id, r.titulo, r.corpo);
    await db().query(`UPDATE pushes_agendados SET enviado = true WHERE id = $1`, [r.id]);
  }
  return rows.length;
}
