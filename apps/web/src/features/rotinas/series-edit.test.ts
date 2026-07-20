import { test } from "node:test";
import assert from "node:assert/strict";
import { aplicarCampoAbaixo, aplicarCamposAbaixo, type SerieEdit } from "./series-edit.ts";

const base: SerieEdit[] = [
  { id: "a", reps: "10", peso: "40" },
  { id: "b", reps: "8", peso: "" },
  { id: "c", reps: "6", peso: "35" },
];

test("aplicarCampoAbaixo: copia reps da série para as de baixo, preserva as de cima e o outro campo", () => {
  const out = aplicarCampoAbaixo(base, 0, "reps");
  assert.deepEqual(out.map((s) => s.reps), ["10", "10", "10"]);
  assert.deepEqual(out.map((s) => s.peso), ["40", "", "35"]); // peso intacto
});

test("aplicarCampoAbaixo: copia peso e só afeta as séries abaixo do índice", () => {
  const out = aplicarCampoAbaixo(base, 1, "peso");
  assert.deepEqual(out.map((s) => s.peso), ["40", "", ""]); // série 0 intacta, 2 recebe o vazio da 1
  assert.deepEqual(out.map((s) => s.reps), ["10", "8", "6"]); // reps intacto
});

test("aplicarCampoAbaixo: na última série não muda nada", () => {
  const out = aplicarCampoAbaixo(base, 2, "reps");
  assert.deepEqual(out, base);
});

test("aplicarCampoAbaixo: índice inválido retorna o array original", () => {
  assert.equal(aplicarCampoAbaixo(base, -1, "reps"), base);
  assert.equal(aplicarCampoAbaixo(base, 9, "peso"), base);
});

test("aplicarCampoAbaixo: é imutável (não muta o original)", () => {
  const copia = base.map((s) => ({ ...s }));
  aplicarCampoAbaixo(base, 0, "reps");
  assert.deepEqual(base, copia);
});

test("aplicarCamposAbaixo: aplica reps e peso juntos às séries de baixo", () => {
  const out = aplicarCamposAbaixo(base, 0, ["reps", "peso"]);
  assert.deepEqual(out.map((s) => s.reps), ["10", "10", "10"]);
  assert.deepEqual(out.map((s) => s.peso), ["40", "40", "40"]);
});

test("aplicarCamposAbaixo: só um campo deixa o outro intacto", () => {
  const out = aplicarCamposAbaixo(base, 0, ["peso"]);
  assert.deepEqual(out.map((s) => s.peso), ["40", "40", "40"]);
  assert.deepEqual(out.map((s) => s.reps), ["10", "8", "6"]);
});

test("aplicarCamposAbaixo: lista vazia devolve o mesmo array", () => {
  assert.equal(aplicarCamposAbaixo(base, 0, []), base);
});
