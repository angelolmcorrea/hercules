// Teste da lógica do timer de descanso (sem browser). Roda com tsx.
import assert from "node:assert/strict";
import { restanteSeg } from "../src/lib/timer.ts";

let ok = 0;
function t(nome: string, fn: () => void): void {
  try { fn(); ok++; console.log("OK  ", nome); }
  catch (e) { console.log("FALHA", nome, (e as Error).message); process.exitCode = 1; }
}

const T = 1_000_000_000_000;

t("no início, restante = duração", () => {
  assert.equal(restanteSeg(T + 90_000, T), 90);
});

t("deriva do relógio: após 30s, restam 60", () => {
  assert.equal(restanteSeg(T + 90_000, T + 30_000), 60);
});

// O bug: em segundo plano o setInterval congela; derivando do relógio, ao voltar
// o restante reflete o tempo real (0 se já passou), em vez de ficar congelado.
t("após segundo plano além do fim, restante = 0 (não congela nem fica negativo)", () => {
  assert.equal(restanteSeg(T + 90_000, T + 120_000), 0);
});

t("arredonda pra cima até zerar de fato", () => {
  assert.equal(restanteSeg(T + 500, T), 1);
  assert.equal(restanteSeg(T, T), 0);
});

console.log(`\n${ok} OK`);
