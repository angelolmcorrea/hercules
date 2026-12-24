// Apoio dos testes de plano: contas de teste, Google simulado e chamadas. Só banco local.
import { ulid } from "ulid";
import type { ClientePlay, CompraPlay } from "../src/lib/play.js";
import type { DiasIniciais } from "../src/lib/fichas-iniciais.js";

const { buildApp } = await import("../src/app.js");
const { emTransacao, pool } = await import("../src/db/pool.js");
const { config } = await import("../src/config.js");
const { criarConta, concluirBoasVindas } = await import("../src/db/contas.js");
const { criarSessao } = await import("../src/db/usuarios.js");
const { trocarPlayNoTeste } = await import("../src/lib/play.js");
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) throw new Error("smoke só roda em banco local");

export const cfg = config as { cobrancaAtiva: boolean };
cfg.cobrancaAtiva = true;
export const db = pool!;
const app = buildApp(); await app.ready();

let falhas = 0;
export function check(n: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${n}`, ok ? "" : JSON.stringify(extra ?? "")?.slice(0, 400));
  if (!ok) falhas++;
}
export interface Resposta { status: number; corpo: any }
export interface Conta { id: string; playId: string; chamar: (m: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => Promise<Resposta> }
const criadas: string[] = [];

export async function novaConta(dias: DiasIniciais | null | "sem-fichas" = 3): Promise<Conta> {
  const email = `plano_${ulid().toLowerCase()}@example.com`;
  const id = await emTransacao((c) => criarConta(c, { metodo: "email", nome: "Teste", email, senhaHash: "x", termosVersao: "t" }));
  criadas.push(id);
  if (dias !== "sem-fichas") await concluirBoasVindas(id, dias);
  const token = ulid() + ulid();
  await criarSessao(token, id, new Date(Date.now() + 3600_000));
  const { rows: [u] } = await db.query<{ play_conta_id: string }>(`SELECT play_conta_id FROM usuarios WHERE id = $1`, [id]);
  return {
    id, playId: u!.play_conta_id,
    async chamar(method, url, payload) {
      const r = await app.inject({ method, url: `/api/v1${url}`, payload, headers: { authorization: `Bearer ${token}` } });
      return { status: r.statusCode, corpo: r.body ? r.json() : null };
    },
  };
}

const DIA = 24 * 3600_000;
export const daqui = (dias: number): Date => new Date(Date.now() + dias * DIA);
export const loja = { compras: new Map<string, CompraPlay | "expirada">(), fora: false, confirmacaoFalha: false, consultas: 0, confirmadas: [] as string[] };
const falso: ClientePlay = {
  async consultar(token) {
    loja.consultas++;
    if (loja.fora) throw new Error("Google Play: sem resposta");
    const c = loja.compras.get(token);
    return !c ? { tipo: "invalida" } : c === "expirada" ? { tipo: "expirada" } : { tipo: "ok", compra: { ...c } };
  },
  async confirmar(token) {
    if (loja.fora || loja.confirmacaoFalha) throw new Error("Google Play: confirmação respondeu 500");
    loja.confirmadas.push(token);
    const c = loja.compras.get(token);
    if (c && c !== "expirada") c.confirmada = true;
  },
};
trocarPlayNoTeste(falso);
export function compra(contaId: string | null, extra: Partial<CompraPlay> = {}): string {
  const token = `tok-${ulid()}`;
  loja.compras.set(token, { estado: "ativa", plano: "mensal", validade: daqui(30), renova: true, confirmada: false, contaId, tokenAnterior: null, ...extra });
  return token;
}
export async function fim(): Promise<never> {
  await db.query(`DELETE FROM usuarios WHERE id = ANY($1)`, [criadas]);
  console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
  await app.close(); await db.end();
  process.exit(falhas === 0 ? 0 : 1);
}
