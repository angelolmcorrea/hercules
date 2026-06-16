import { test } from "node:test";
import assert from "node:assert/strict";
import { montarSeriesDaFicha, type MontarExercicio } from "./sessao-montagem.js";

const exs: MontarExercicio[] = [
  { id: "re1", exercicioId: "ex1", exercicio: { nome: "Supino" }, posicao: 0, seriesAlvo: 2, repsAlvo: "8-10", pesoAlvo: 40 },
  { id: "re2", exercicioId: "ex2", exercicio: { nome: "Agacho" }, posicao: 1, seriesAlvo: null, repsAlvo: null, pesoAlvo: null },
];

function idSeq(): () => string {
  let n = 0;
  return () => `id${++n}`;
}

test("nº de séries: usa seriesAlvo; default 3 quando null/<=0", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re1").length, 2);
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re2").length, 3);
});

test("num_serie é sequencial por exercício a partir de 1", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re1").map((x) => x.numSerie), [1, 2]);
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re2").map((x) => x.numSerie), [1, 2, 3]);
});

test("peso: cargas[i] tem prioridade; senão pesoAlvo; senão null", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [42, 44] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [42, 44]);
  const re2 = s.filter((x) => x.rotinaExercicioId === "re2");
  assert.deepEqual(re2.map((x) => x.peso), [null, null, null]);
});

test("peso: falta carga numa série cai no pesoAlvo", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [42] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [42, 40]);
});

test("ids vêm do novoId injetado; repsAlvo/exercicioNome/posicaoEx preenchidos", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.map((x) => x.id), ["id1", "id2", "id3", "id4", "id5"]);
  assert.equal(s[0]!.repsAlvo, "8-10");
  assert.equal(s[2]!.repsAlvo, "");
  assert.equal(s[0]!.exercicioNome, "Supino");
  assert.equal(s[2]!.posicaoEx, 1);
});

console.log("sessao-montagem: testes definidos");
