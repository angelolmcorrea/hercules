// Teste das funções puras da fila (sem browser). Roda com tsx.
import assert from "node:assert/strict";
import { backoffMs, carregar, ehRetentavel, enfileirarCriacao, limpar, limparCriacao, mesclar, patchIgual, type SeriePatch } from "../src/features/sessao/fila-salvamento.ts";
import { ApiError } from "../src/services/api-error.ts";

let ok = 0;
function t(nome: string, fn: () => void): void {
  try { fn(); ok++; console.log("OK  ", nome); }
  catch (e) { console.log("FALHA", nome, (e as Error).message); process.exitCode = 1; }
}

t("backoff: 0->1s, 1->2s, cap 30s", () => {
  assert.equal(backoffMs(0), 1000);
  assert.equal(backoffMs(1), 2000);
  assert.equal(backoffMs(10), 30000);
});

t("ehRetentavel: rede(true), 500(true), 404(false)", () => {
  assert.equal(ehRetentavel(new Error("network")), true);
  assert.equal(ehRetentavel(new ApiError(500, "x")), true);
  assert.equal(ehRetentavel(new ApiError(404, "x")), false);
});

t("mesclar: coalesce por serie, último campo vence", () => {
  let m = new Map<string, SeriePatch>();
  m = mesclar(m, "s1", { peso: 50 });
  m = mesclar(m, "s1", { reps: 10, peso: 52 });
  assert.deepEqual(m.get("s1"), { peso: 52, reps: 10 });
  assert.equal(m.size, 1);
});

t("patchIgual: compara os 5 campos", () => {
  const a: SeriePatch = { peso: 50, reps: 10, rpe: 8, aquecimento: false, concluida: true };
  assert.equal(patchIgual(a, { peso: 50, reps: 10, rpe: 8, aquecimento: false, concluida: true }), true);
  assert.equal(patchIgual(a, { peso: 51, reps: 10, rpe: 8, aquecimento: false, concluida: true }), false);
  assert.equal(patchIgual(undefined, a), false);
});

t("enfileirarCriacao/limparCriacao persistem e limpam o pendente criar", () => {
  // localStorage stub mínimo (script roda em node, sem DOM)
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: () => null,
    length: 0,
  } as Storage;

  limpar();
  const input = { rotinaId: "r1", rotinaNome: "Peito", series: [] };
  enfileirarCriacao("sess1", input);
  assert.deepEqual(carregar().criar, { id: "sess1", input });

  limparCriacao();
  assert.equal(carregar().criar, null);
});

console.log(`\n${ok} testes OK`);
