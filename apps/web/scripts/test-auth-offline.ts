import assert from "node:assert/strict";
import { resolverAuth, type ResultadoAuth } from "../src/features/auth/auth-offline.ts";
const ANGELO = { usuario: "angelo", admin: true, metodo: "usuario" as const, email: null, boasVindas: false };
const JOAO = { ...ANGELO, usuario: "joao", admin: false };
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

t("200 ok -> usa o novo usuario", () => {
  const r: ResultadoAuth = { tipo: "ok", conta: { id: "1", ...ANGELO } };
  assert.deepEqual(resolverAuth(r, null), ANGELO);
});
t("401 -> desloga (null) mesmo com persistido", () => {
  assert.equal(resolverAuth({ tipo: "deslogar" }, ANGELO), null);
});
t("offline -> mantem o persistido", () => {
  assert.deepEqual(resolverAuth({ tipo: "offline" }, JOAO), JOAO);
});
t("offline sem persistido -> null (cai no login)", () => {
  assert.equal(resolverAuth({ tipo: "offline" }, null), null);
});
console.log(`\n${ok} OK`);
