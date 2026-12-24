import { Pool, type PoolClient } from "pg";
import { config } from "../config.js";

// Pool único do Postgres. Null quando não há DATABASE_URL (permite subir a API
// em dev sem banco; o healthcheck reporta db:"down").
export const pool: Pool | null = config.databaseUrl
  ? new Pool({ connectionString: config.databaseUrl })
  : null;

export async function pingDb(): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function emTransacao<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
