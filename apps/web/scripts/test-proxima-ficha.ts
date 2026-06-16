import assert from "node:assert/strict";
import { proximaFicha, rotulosDias } from "../src/lib/proxima-ficha.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

const R = (id: string, posicao: number, diasSemana: number[]) => ({ id, posicao, diasSemana });
const A = R("a", 0, [1]), B = R("b", 1, [3]), C = R("c", 2, [5]);

t("dia de hoje com ficha marcada -> a de hoje", () => {
  assert.equal(proximaFicha([A, B, C], [], 3)?.id, "b"); // hoje=qua -> B
});
t("varias no mesmo dia -> primeira por posicao", () => {
  const X = R("x", 5, [3]);
  assert.equal(proximaFicha([X, B], [], 3)?.id, "b"); // B posicao 1 < X posicao 5
});
t("sem ficha de hoje -> seguinte ao ultimo treino", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "a", concluidaEm: "2026-06-15T10:00:00Z" }], 2)?.id, "b"); // hoje=ter (ninguem), ultimo=A -> B
});
t("ultimo treino na ultima ficha -> circular pra primeira", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "c", concluidaEm: "x" }], 2)?.id, "a");
});
t("nunca treinou e sem ficha de hoje -> primeira", () => {
  assert.equal(proximaFicha([A, B, C], [], 2)?.id, "a");
});
t("ficha do ultimo treino apagada -> primeira", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "zzz", concluidaEm: "x" }], 2)?.id, "a");
});
t("rotulosDias formata", () => {
  assert.equal(rotulosDias([1, 3, 5]), "Seg · Qua · Sex");
  assert.equal(rotulosDias([]), "");
});
console.log(`\n${ok} OK`);
