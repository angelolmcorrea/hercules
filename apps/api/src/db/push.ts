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

// Upsert por endpoint: re-subscrever do mesmo device atualiza as chaves.
export async function salvar(endpoint: string, p256dh: string, auth: string): Promise<void> {
  await db().query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth)
     VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [endpoint, p256dh, auth],
  );
}

export async function listarTodas(): Promise<PushRow[]> {
  const { rows } = await db().query<PushRow>(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions`,
  );
  return rows;
}

export async function remover(endpoint: string): Promise<void> {
  await db().query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
}
