import { Pool } from "pg";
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
