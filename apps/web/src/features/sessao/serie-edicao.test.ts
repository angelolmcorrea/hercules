import { test } from "node:test";
import assert from "node:assert/strict";
import {
  marcarEdicao,
  podeAplicarAbaixo,
  textoParaNumero,
  aplicarEdicaoAbaixo,
} from "./serie-edicao.ts";
import type { SerieEdit } from "../rotinas/series-edit.ts";

const series: SerieEdit[] = [
  { id: "a", reps: "10", peso: "40" },
  { id: "b", reps: "8", peso: "" },
  { id: "c", reps: "6", peso: "35" },
];

test("marcarEdicao: primeira edição de uma série marca só o campo editado", () => {
  const e = marcarEdicao(null, 0, "reps");
  assert.deepEqual(e, { i: 0, reps: true, peso: false });
});

test("marcarEdicao: editar outro campo da MESMA série soma ao rastreio", () => {
  const e1 = marcarEdicao(null, 0, "reps");
  const e2 = marcarEdicao(e1, 0, "peso");
  assert.deepEqual(e2, { i: 0, reps: true, peso: true });
});

test("marcarEdicao: editar campo de OUTRA série reinicia o rastreio", () => {
  const e1 = marcarEdicao(null, 0, "reps");
  const e2 = marcarEdicao(e1, 1, "peso");
  assert.deepEqual(e2, { i: 1, reps: false, peso: true });
});

test("podeAplicarAbaixo: null nunca mostra o botão", () => {
  assert.equal(podeAplicarAbaixo(null, 3), false);
});

test("podeAplicarAbaixo: última série do exercício não mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 2, reps: true, peso: false }, 3), false);
});

test("podeAplicarAbaixo: série com série abaixo e campo marcado mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 0, reps: true, peso: false }, 3), true);
});

test("podeAplicarAbaixo: nenhum campo marcado não mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 0, reps: false, peso: false }, 3), false);
});

test("textoParaNumero: vazio vira null, texto numérico vira number", () => {
  assert.equal(textoParaNumero(""), null);
  assert.equal(textoParaNumero("10"), 10);
  assert.equal(textoParaNumero("10.5"), 10.5);
});

test("aplicarEdicaoAbaixo: edição nula devolve a mesma série e nenhum patch", () => {
  const out = aplicarEdicaoAbaixo(series, null);
  assert.equal(out.series, series);
  assert.deepEqual(out.patches, []);
});

test("aplicarEdicaoAbaixo: aplica só reps, gera um patch por série abaixo", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 0, reps: true, peso: false });
  assert.deepEqual(out.series.map((s) => s.reps), ["10", "10", "10"]);
  assert.deepEqual(out.series.map((s) => s.peso), ["40", "", "35"]); // peso intacto
  assert.deepEqual(out.patches, [
    { id: "b", patch: { reps: 10 } },
    { id: "c", patch: { reps: 10 } },
  ]);
});

test("aplicarEdicaoAbaixo: aplica reps e peso juntos", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 0, reps: true, peso: true });
  assert.deepEqual(out.patches, [
    { id: "b", patch: { reps: 10, peso: 40 } },
    { id: "c", patch: { reps: 10, peso: 40 } },
  ]);
});

test("aplicarEdicaoAbaixo: campo vazio na série de origem aplica null abaixo", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 1, reps: false, peso: true });
  assert.deepEqual(out.patches, [{ id: "c", patch: { peso: null } }]);
});

test("aplicarEdicaoAbaixo: não gera patch pra série editada nem pras de cima", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 1, reps: true, peso: false });
  assert.equal(out.patches.some((p) => p.id === "a" || p.id === "b"), false);
});
