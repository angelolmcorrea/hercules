import type { Usuario } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface UsuarioRow { id: string; usuario: string; senha_hash: string; admin: boolean; criado_em: Date; }
function toUsuario(r: UsuarioRow): Usuario {
  return { id: r.id, usuario: r.usuario, admin: r.admin, criadoEm: r.criado_em.toISOString() };
}

export async function buscarPorUsuario(usuario: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios WHERE usuario = $1`, [usuario]);
  return rows[0] ?? null;
}
export async function buscarPorId(id: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios WHERE id = $1`, [id]);
  return rows[0] ?? null;
}
export async function listar(): Promise<Usuario[]> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios ORDER BY usuario`);
  return rows.map(toUsuario);
}
export async function criar(id: string, usuario: string, senhaHash: string, admin: boolean): Promise<Usuario> {
  const { rows } = await db().query<UsuarioRow>(
    `INSERT INTO usuarios (id, usuario, senha_hash, admin) VALUES ($1,$2,$3,$4) RETURNING id, usuario, senha_hash, admin, criado_em`,
    [id, usuario, senhaHash, admin],
  );
  return toUsuario(rows[0]!);
}
export async function excluir(id: string): Promise<boolean> {
  const { rowCount } = await db().query(`DELETE FROM usuarios WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}
export async function definirAdmin(id: string, admin: boolean): Promise<boolean> {
  const { rowCount } = await db().query(`UPDATE usuarios SET admin = $2 WHERE id = $1`, [id, admin]);
  return (rowCount ?? 0) > 0;
}
export async function definirSenha(id: string, senhaHash: string): Promise<boolean> {
  const { rowCount } = await db().query(`UPDATE usuarios SET senha_hash = $2 WHERE id = $1`, [id, senhaHash]);
  return (rowCount ?? 0) > 0;
}
export async function contarAdmins(): Promise<number> {
  const { rows } = await db().query<{ n: string }>(`SELECT count(*) AS n FROM usuarios WHERE admin = true`);
  return Number(rows[0]!.n);
}

// --- sessões de auth ---
export async function criarSessao(token: string, usuarioId: string, expiraEm: Date): Promise<void> {
  await db().query(`INSERT INTO sessoes_auth (token, usuario_id, expira_em) VALUES ($1,$2,$3)`, [token, usuarioId, expiraEm]);
}
export async function buscarSessao(token: string): Promise<{ usuarioId: string } | null> {
  const { rows } = await db().query<{ usuario_id: string }>(`SELECT usuario_id FROM sessoes_auth WHERE token = $1 AND expira_em > now()`, [token]);
  return rows[0] ? { usuarioId: rows[0].usuario_id } : null;
}
export async function apagarSessao(token: string): Promise<void> {
  await db().query(`DELETE FROM sessoes_auth WHERE token = $1`, [token]);
}
export async function apagarSessoesDoUsuario(usuarioId: string): Promise<void> {
  await db().query(`DELETE FROM sessoes_auth WHERE usuario_id = $1`, [usuarioId]);
}
