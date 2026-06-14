// Smoke do pipeline de push (server-side). EXIGE Postgres (hercules_dev) com a
// migration aplicada. Não envia push real (isso é validação manual no iPhone):
// valida vapid-public-key, subscribe (persistência) e o test endpoint agendando.
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import * as pushDb from "../src/db/push.js";

const app = buildApp();
await app.ready();

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

// limpa resíduo de execuções anteriores
await pool!.query("DELETE FROM push_subscriptions WHERE endpoint LIKE 'https://smoke.test/%'");

const vapid = await app.inject({ method: "GET", url: "/api/v1/push/vapid-public-key" });
check("vapid-public-key => 200", vapid.statusCode === 200, vapid.statusCode);
check("vapid-public-key não vazia", typeof vapid.json().key === "string" && vapid.json().key.length > 0);

const fakeSub = {
  endpoint: `https://smoke.test/${crypto.randomUUID()}`,
  keys: { p256dh: "BPexemploChavePublica", auth: "authExemplo" },
};
const sub = await app.inject({ method: "POST", url: "/api/v1/push/subscribe", payload: fakeSub });
check("subscribe => 201", sub.statusCode === 201, sub.statusCode);

const todas = await pushDb.listarTodas();
check("subscription persistida", todas.some((s) => s.endpoint === fakeSub.endpoint));

const ruim = await app.inject({ method: "POST", url: "/api/v1/push/subscribe", payload: { endpoint: "x" } });
check("subscribe inválida => 400", ruim.statusCode === 400, ruim.statusCode);

const teste = await app.inject({ method: "POST", url: "/api/v1/push/test", payload: { delaySeg: 0 } });
check("test => 200 com contagem", teste.statusCode === 200 && typeof teste.json().agendados === "number", teste.statusCode);

// limpeza
await pushDb.remover(fakeSub.endpoint);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
