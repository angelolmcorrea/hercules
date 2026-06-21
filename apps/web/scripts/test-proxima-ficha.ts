import assert from "node:assert/strict";
import { proximasFichas, rotulosDias } from "../src/lib/proxima-ficha.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

const R = (id: string, posicao: number, diasSemana: number[]) => ({ id, posicao, diasSemana });
const A = R("a", 0, [1]), B = R("b", 1, [3]), C = R("c", 2, [5]);

t("dia de hoje com ficha marcada -> a de hoje", () => {
  assert.equal(proximasFichas([A, B, C], [], 3)[0]?.id, "b"); // hoje=qua -> B
});
t("varias no mesmo dia -> todas em ordem de posicao", () => {
  const X = R("x", 5, [3]);
  assert.deepEqual(proximasFichas([X, B], [], 3).map((f) => f.id), ["b", "x"]); // B posicao 1 antes de X posicao 5
});
t("dia sem fichas -> array de 1 (rotacao)", () => {
  const r = proximasFichas([A, B, C], [{ rotinaId: "a", concluidaEm: "2026-06-15T10:00:00Z" }], 2); // hoje=ter (ninguem)
  assert.equal(r.length, 1);
  assert.equal(r[0]?.id, "b"); // ultimo=A -> seguinte B
});
t("ultimo treino na ultima ficha -> circular pra primeira", () => {
  assert.equal(proximasFichas([A, B, C], [{ rotinaId: "c", concluidaEm: "x" }], 2)[0]?.id, "a");
});
t("nunca treinou e sem ficha de hoje -> primeira", () => {
  assert.equal(proximasFichas([A, B, C], [], 2)[0]?.id, "a");
});
t("ficha do ultimo treino apagada -> primeira", () => {
  assert.equal(proximasFichas([A, B, C], [{ rotinaId: "zzz", concluidaEm: "x" }], 2)[0]?.id, "a");
});
t("sem rotinas -> array vazio", () => {
  assert.deepEqual(proximasFichas([], [], 2), []);
});
t("rotulosDias formata", () => {
  assert.equal(rotulosDias([1, 3, 5]), "Seg · Qua · Sex");
  assert.equal(rotulosDias([]), "");
});
console.log(`\n${ok} OK`);
