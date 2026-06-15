import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

export interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Upsert por endpoint: re-subscrever do mesmo device atualiza as chaves e o dono
// (o endpoint é único globalmente; se o device trocar de usuário, a posse migra).
export async function salvar(usuarioId: string, endpoint: string, p256dh: string, auth: string): Promise<void> {
  await db().query(
    `INSERT INTO push_subscriptions (endpoint, usuario_id, p256dh, auth)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [endpoint, usuarioId, p256dh, auth],
  );
}

// Inscrições de um usuário (usado ao disparar push só pra ele).
export async function listarDe(usuarioId: string): Promise<PushRow[]> {
  const { rows } = await db().query<PushRow>(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE usuario_id = $1`,
    [usuarioId],
  );
  return rows;
}

// Remoção por endpoint. Subscriptions mortas (404/410) detectadas no envio podem ser
// removidas sem conhecer o dono; endpoint é a PK, então a remoção é segura/global.
export async function remover(endpoint: string): Promise<void> {
  await db().query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
}
