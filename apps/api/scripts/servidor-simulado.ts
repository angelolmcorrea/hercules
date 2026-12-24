// API local com a cobrança ligada e o Google simulado, para percorrer o app no emulador.
// Aceita os tokens de apps/web/src/features/plano/loja-simulada.ts: sim|plano|conta|instante|instante anterior.
import { buildApp } from "../src/app.js";
import { config } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { trocarPlayNoTeste } from "../src/lib/play.js";

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) throw new Error("só roda com banco local");
(config as { cobrancaAtiva: boolean }).cobrancaAtiva = true;
trocarPlayNoTeste({
  async consultar(token) {
    const [marca, plano, contaId, instante, anterior] = token.split("|");
    if (marca !== "sim" || (plano !== "mensal" && plano !== "anual") || !contaId) return { tipo: "invalida" };
    const { rows } = anterior ? await pool!.query<{ token: string }>(`SELECT token FROM assinaturas WHERE split_part(token, '|', 4) = $1`, [anterior]) : { rows: [] };
    // Encerrada direto no banco (para ver o vencimento) continua encerrada.
    const { rows: [atual] } = await pool!.query<{ estado: string; validade: Date | null }>(`SELECT estado, validade FROM assinaturas WHERE token = $1`, [token]);
    if (atual?.estado === "encerrada") return { tipo: "ok", compra: { estado: "encerrada", plano, validade: atual.validade, renova: false, confirmada: true, contaId, tokenAnterior: null } };
    const validade = new Date(Number(instante) + 7 * 24 * 3600_000);
    return { tipo: "ok", compra: { estado: "ativa", plano, validade, renova: true, confirmada: false, contaId, tokenAnterior: rows[0]?.token ?? null } };
  },
  async confirmar() {},
});
const app = buildApp();
await app.listen({ port: 3001, host: "127.0.0.1" });
console.log("API simulada em http://127.0.0.1:3001, cobrança ligada");
