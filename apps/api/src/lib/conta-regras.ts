import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

// Simples de propósito: quem valida de verdade é o código enviado. Recusa vírgula e
// quebra de linha para o campo nunca virar mais de um destinatário.
const RE_EMAIL = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"().]{2,}$/;

export function normalizarEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && RE_EMAIL.test(e) ? e : null;
}

export function normalizarNome(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.trim().replace(/\s+/g, " ");
  return n.length >= 1 && n.length <= 60 ? n : null;
}

export function gerarCodigo(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCodigo(segredo: string, pedido: string, codigo: string): string {
  return createHmac("sha256", segredo).update(`${pedido}|${codigo}`).digest("base64url");
}

export function codigoConfere(segredo: string, pedido: string, codigo: string, hash: string): boolean {
  const a = Buffer.from(hashCodigo(segredo, pedido, codigo));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}
