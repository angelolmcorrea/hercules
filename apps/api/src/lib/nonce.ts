import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const NONCE_MS = 10 * 60 * 1000;
const assinar = (segredo: string, base: string): string => createHmac("sha256", segredo).update(`nonce|${base}`).digest("base64url");

// Assinado em vez de gravado: pedir nonce não escreve no banco. Só o usado é registrado.
export function gerarNonce(segredo: string, agora: number): string {
  const base = `${agora + NONCE_MS}.${randomBytes(16).toString("base64url")}`;
  return `${base}.${assinar(segredo, base)}`;
}

export function nonceValido(segredo: string, nonce: string, agora: number): boolean {
  const [validade, aleatorio, assinatura, ...resto] = nonce.split(".");
  if (!validade || !aleatorio || !assinatura || resto.length > 0) return false;
  const a = Buffer.from(assinar(segredo, `${validade}.${aleatorio}`));
  const b = Buffer.from(assinatura);
  return a.length === b.length && timingSafeEqual(a, b) && Number(validade) > agora;
}
