import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Parâmetros scrypt (128*N*r = 16MB, dentro do maxmem padrão de 32MB).
const N = 16384, r = 8, p = 1, KEYLEN = 32;

// Assíncrono: a versão síncrona para a API inteira a cada senha conferida.
function derivar(senha: string, salt: Buffer, tamanho: number, opcoes: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, erro) => scrypt(senha, salt, tamanho, opcoes, (e, chave) => (e ? erro(e) : ok(chave))));
}

export function erroDaSenhaNova(v: unknown): string | null {
  return typeof v === "string" && v.length >= 8 && v.length <= 128 ? null : "a senha precisa ter de 8 a 128 caracteres";
}

export async function hashSenha(senha: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derivar(senha, salt, KEYLEN, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verificarSenha(senha: string, armazenado: string): Promise<boolean> {
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, sN, sr, sp, saltB64, hashB64] = partes;
  const esperado = Buffer.from(hashB64!, "base64");
  try {
    const calc = await derivar(senha, Buffer.from(saltB64!, "base64"), esperado.length, { N: Number(sN), r: Number(sr), p: Number(sp) });
    return calc.length === esperado.length && timingSafeEqual(calc, esperado);
  } catch {
    return false;
  }
}

// Conta inexistente gasta o mesmo tempo de uma senha errada, para a demora não revelar quem tem conta.
let hashFalso: Promise<string> | null = null;
export async function gastarTempoDeSenha(senha: string): Promise<void> {
  hashFalso ??= hashSenha("conta inexistente");
  await verificarSenha(senha, await hashFalso);
}
