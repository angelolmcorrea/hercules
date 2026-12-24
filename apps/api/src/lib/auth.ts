import { randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { UsuarioAtual } from "@hercules/shared";
import { isProd } from "../config.js";
import * as usuariosDb from "../db/usuarios.js";

export const COOKIE_NOME = "hercules_sessao";
const TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 dias

export function gerarToken(): string {
  return randomBytes(32).toString("base64url");
}
export function expiraEm(): Date {
  return new Date(Date.now() + TTL_MS);
}
export function cookieSessao(token: string): string {
  const p = [`${COOKIE_NOME}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.floor(TTL_MS / 1000)}`];
  if (isProd) p.push("Secure");
  return p.join("; ");
}
export function cookieLimpo(): string {
  const p = [`${COOKIE_NOME}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isProd) p.push("Secure");
  return p.join("; ");
}
export function lerCookie(header: string | undefined, nome: string): string | null {
  if (!header) return null;
  for (const par of header.split(";")) {
    const i = par.indexOf("=");
    if (i !== -1 && par.slice(0, i).trim() === nome) return par.slice(i + 1).trim();
  }
  return null;
}
// App nativo (Capacitor) roda em origem cruzada (capacitor://localhost) — cookie de
// sessão não é confiável lá (SameSite/ITP do WKWebView). Login devolve o token no
// corpo também, e o app nativo manda em Authorization: Bearer em vez de cookie.
export function lerBearer(header: string | undefined): string | null {
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}
export async function resolverUsuario(req: FastifyRequest): Promise<UsuarioAtual | null> {
  const token = lerCookie(req.headers.cookie, COOKIE_NOME) ?? lerBearer(req.headers.authorization);
  if (!token) return null;
  const sessao = await usuariosDb.buscarSessao(token);
  if (!sessao) return null;
  const u = await usuariosDb.buscarPorId(sessao.usuarioId);
  if (!u) return null;
  return {
    id: u.id, usuario: usuariosDb.nomeExibido(u), email: u.email, metodo: u.metodo, admin: u.admin,
    boasVindas: u.boas_vindas_em === null,
  };
}
export async function abrirSessao(reply: FastifyReply, usuarioId: string): Promise<{ token: string }> {
  const token = gerarToken();
  await usuariosDb.criarSessao(token, usuarioId, expiraEm());
  reply.header("set-cookie", cookieSessao(token));
  // Cookie serve o PWA (mesma origem); o token no corpo serve o app nativo, em Authorization: Bearer.
  return { token };
}
export function clientIp(req: FastifyRequest): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    const partes = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (partes.length > 0) return partes[partes.length - 1]!;
  }
  return req.ip;
}
