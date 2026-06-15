import { createHash } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { config, isProd } from "../config.js";

// Auth single-user (item 4): senha única no `.env` (APP_SENHA). Sem store de
// sessão — o cookie carrega um token determinístico derivado da senha, validado
// a cada request. Cookie de longa duração mantém o PWA logado entre aberturas
// (resolve o re-pedir senha do Basic Auth no iOS).
export const COOKIE_NOME = "hercules_auth";

export function tokenEsperado(): string {
  return createHash("sha256").update("hercules:" + config.appSenha).digest("hex");
}

export function cookieAuth(): string {
  const p = [`${COOKIE_NOME}=${tokenEsperado()}`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=31536000"];
  if (isProd) p.push("Secure");
  return p.join("; ");
}

function lerCookie(header: string | undefined, nome: string): string | null {
  if (!header) return null;
  for (const par of header.split(";")) {
    const i = par.indexOf("=");
    if (i !== -1 && par.slice(0, i).trim() === nome) return par.slice(i + 1).trim();
  }
  return null;
}

// Sem senha configurada (dev) => libera tudo. Com senha => exige cookie válido.
export function autenticado(req: FastifyRequest): boolean {
  if (!config.appSenha) return true;
  return lerCookie(req.headers.cookie, COOKIE_NOME) === tokenEsperado();
}

// IP real do cliente atrás do Caddy: a última entrada do X-Forwarded-For é a que
// o Caddy adiciona (não falsificável pelo cliente); fallback pro req.ip.
export function clientIp(req: FastifyRequest): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    const partes = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (partes.length > 0) return partes[partes.length - 1]!;
  }
  return req.ip;
}
