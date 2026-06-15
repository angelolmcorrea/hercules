import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Parâmetros scrypt (128*N*r = 16MB, dentro do maxmem padrão de 32MB).
const N = 16384, r = 8, p = 1, KEYLEN = 32;

export function hashSenha(senha: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(senha, salt, KEYLEN, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verificarSenha(senha: string, armazenado: string): boolean {
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, sN, sr, sp, saltB64, hashB64] = partes;
  const salt = Buffer.from(saltB64!, "base64");
  const esperado = Buffer.from(hashB64!, "base64");
  let calc: Buffer;
  try {
    calc = scryptSync(senha, salt, esperado.length, { N: Number(sN), r: Number(sr), p: Number(sp) });
  } catch {
    return false;
  }
  return calc.length === esperado.length && timingSafeEqual(calc, esperado);
}
