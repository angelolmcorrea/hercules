import { ulid } from "ulid";
import type { PoolClient } from "pg";
import { pool } from "./pool.js";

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

export function ehDuplicado(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "23505";
}

type NovaConta =
  | { metodo: "email"; nome: string; email: string; senhaHash: string; termosVersao: string }
  | { metodo: "google"; nome: string; email: string; googleId: string; termosVersao: string };

export async function criarConta(c: PoolClient, n: NovaConta): Promise<string> {
  const id = ulid();
  await c.query(
    `INSERT INTO usuarios (id, metodo, nome, email, senha_hash, google_id, termos_versao, termos_aceitos_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
    [id, n.metodo, n.nome, n.email, n.metodo === "email" ? n.senhaHash : null, n.metodo === "google" ? n.googleId : null, n.termosVersao],
  );
  return id;
}

// As chaves estrangeiras apagam em cascata fichas, treinos, corridas, perfil, exercícios
// próprios e acessos. O bloqueio impede dois admins de saírem ao mesmo tempo.
export async function excluirConta(id: string): Promise<"ok" | "ultimo-admin" | "inexistente"> {
  return emTransacao(async (c) => {
    const { rows } = await c.query<{ id: string }>(`SELECT id FROM usuarios WHERE admin ORDER BY id FOR UPDATE`);
    if (rows.length === 1 && rows[0]!.id === id) return "ultimo-admin";
    const alvo = await c.query<{ email: string | null }>(`DELETE FROM usuarios WHERE id = $1 RETURNING email`, [id]);
    if (alvo.rowCount === 0) return "inexistente";
    if (alvo.rows[0]!.email) {
      await c.query(`DELETE FROM codigos_email WHERE email = $1`, [alvo.rows[0]!.email]);
      // Tira o endereço, mas mantém a contagem do teto diário de envios.
      await c.query(`UPDATE envios_email SET email = '' WHERE email = $1`, [alvo.rows[0]!.email]);
    }
    return "ok";
  });
}
