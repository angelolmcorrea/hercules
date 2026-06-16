import assert from "node:assert/strict";
import { resolverAuth, type ResultadoAuth } from "../src/features/auth/auth-offline.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

t("200 ok -> usa o novo usuario", () => {
  const r: ResultadoAuth = { tipo: "ok", usuario: "angelo", admin: true };
  assert.deepEqual(resolverAuth(r, null), { usuario: "angelo", admin: true });
});
t("401 -> desloga (null) mesmo com persistido", () => {
  assert.equal(resolverAuth({ tipo: "deslogar" }, { usuario: "angelo", admin: true }), null);
});
t("offline -> mantem o persistido", () => {
  assert.deepEqual(resolverAuth({ tipo: "offline" }, { usuario: "joao", admin: false }), { usuario: "joao", admin: false });
});
t("offline sem persistido -> null (cai no login)", () => {
  assert.equal(resolverAuth({ tipo: "offline" }, null), null);
});
console.log(`\n${ok} OK`);
