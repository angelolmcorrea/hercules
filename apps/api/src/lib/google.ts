import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { normalizarEmail, normalizarNome } from "./conta-regras.js";
import { nonceValido } from "./nonce.js";

export interface PessoaGoogle { googleId: string; email: string; nome: string; nonce: string }
type Dados = { sub?: string; email?: string; email_verified?: boolean; name?: string; nonce?: string };
type Verificador = (idToken: string) => Promise<Dados | undefined>;

const cliente = new OAuth2Client();
// Confere assinatura, validade, emissor e destinatário.
let verificador: Verificador = async (idToken) =>
  (await cliente.verifyIdToken({ idToken, audience: config.googleClientId })).getPayload();

export function trocarVerificadorNoTeste(v: Verificador): void {
  if (process.env.NODE_ENV === "production") throw new Error("só em teste");
  verificador = v;
}

export async function lerTokenGoogle(idToken: unknown): Promise<PessoaGoogle | null> {
  if (!config.googleClientId || typeof idToken !== "string" || idToken.length > 8192) return null;
  let d: Dados | undefined;
  try { d = await verificador(idToken); } catch { return null; }
  const email = normalizarEmail(d?.email);
  if (!d?.sub || !email || d.email_verified !== true || !d.nonce || !nonceValido(config.contaSegredo, d.nonce, Date.now())) return null;
  return { googleId: d.sub, email, nome: normalizarNome(d.name?.slice(0, 60)) ?? email.split("@")[0]!.slice(0, 60), nonce: d.nonce };
}
