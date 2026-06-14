// Smoke da fatia 0: monta o app e injeta GET /health. Não abre porta nem exige
// banco — valida que o app sobe e a rota responde com o shape esperado.
import { buildApp } from "../src/app.js";

const app = buildApp();
const res = await app.inject({ method: "GET", url: "/health" });

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

const body = res.json() as { status?: string; service?: string; db?: string };
check("GET /health => 200", res.statusCode === 200, res.statusCode);
check("status = ok", body.status === "ok");
check("service = hercules-api", body.service === "hercules-api");
check("db é up|down", body.db === "up" || body.db === "down", body.db);

await app.close();
process.exit(falhas === 0 ? 0 : 1);
