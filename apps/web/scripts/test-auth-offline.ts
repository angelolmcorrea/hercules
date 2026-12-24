import assert from "node:assert/strict";
import type { Plano } from "@hercules/shared";
import { carregarAuth, resolverAuth, salvarAuth, type ResultadoAuth } from "../src/features/auth/auth-offline.ts";
const ANGELO = { usuario: "angelo", admin: true, metodo: "usuario" as const, email: null, boasVindas: false, plano: null, playContaId: null };
const PLANO: Plano = { completo: true, origem: "assinatura", validade: "2027-02-01T00:00:00.000Z", renova: true, estado: "ativa", periodo: "mensal", fichaLivreId: null, faltaEscolher: false };
const JOAO = { ...ANGELO, usuario: "joao", admin: false };
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

t("200 ok -> usa o novo usuario", () => {
  const r: ResultadoAuth = { tipo: "ok", conta: { id: "1", ...ANGELO, plano: PLANO, playContaId: "pc" } };
  assert.deepEqual(resolverAuth(r, null), { ...ANGELO, plano: PLANO, playContaId: "pc" });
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
t("plano fica guardado no aparelho; salvo por versao antiga volta sem plano", () => {
  const m = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  salvarAuth({ ...ANGELO, plano: PLANO, playContaId: "pc" });
  assert.deepEqual(carregarAuth()?.plano, PLANO);
  m.set("hercules.auth", JSON.stringify({ usuario: "angelo", admin: true }));
  assert.equal(carregarAuth()?.plano, null);
});
console.log(`\n${ok} OK`);
