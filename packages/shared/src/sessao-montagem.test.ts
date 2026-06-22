import { test } from "node:test";
import assert from "node:assert/strict";
import { montarSeriesDaFicha, type MontarExercicio } from "./sessao-montagem.js";

const exs: MontarExercicio[] = [
  {
    id: "re1", exercicioId: "ex1", exercicio: { nome: "Supino" }, posicao: 0,
    series: [
      { numSerie: 1, repsAlvo: "10", pesoAlvo: 40 },
      { numSerie: 2, repsAlvo: "8", pesoAlvo: 42 },
    ],
  },
  {
    id: "re2", exercicioId: "ex2", exercicio: { nome: "Agacho" }, posicao: 1,
    series: [
      { numSerie: 1, repsAlvo: null, pesoAlvo: null },
      { numSerie: 2, repsAlvo: null, pesoAlvo: null },
      { numSerie: 3, repsAlvo: null, pesoAlvo: null },
    ],
  },
];

function idSeq(): () => string {
  let n = 0;
  return () => `id${++n}`;
}

test("nº de séries = series.length por exercício", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re1").length, 2);
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re2").length, 3);
});

test("numSerie vem da série; sequencial a partir de 1", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re1").map((x) => x.numSerie), [1, 2]);
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re2").map((x) => x.numSerie), [1, 2, 3]);
});

test("peso: cargas[i] (última vez) tem prioridade; senão pesoAlvo da série; senão null", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [{ peso: 50, reps: 10 }, { peso: 52, reps: 8 }] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [50, 52]);
  assert.deepEqual(re1.map((x) => x.reps), [10, 8]);
  const re2 = s.filter((x) => x.rotinaExercicioId === "re2");
  assert.deepEqual(re2.map((x) => x.peso), [null, null, null]);
  assert.deepEqual(re2.map((x) => x.reps), [null, null, null]);
});

test("peso: falta carga numa série cai no pesoAlvo da série", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [{ peso: 50, reps: 10 }] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [50, 42]); // série 2 sem carga -> pesoAlvo 42
  assert.deepEqual(re1.map((x) => x.reps), [10, null]);
});

test("ids do novoId; repsAlvo/exercicioNome/posicaoEx preenchidos", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.map((x) => x.id), ["id1", "id2", "id3", "id4", "id5"]);
  assert.equal(s[0]!.repsAlvo, "10");
  assert.equal(s[2]!.repsAlvo, ""); // null -> ""
  assert.equal(s[0]!.exercicioNome, "Supino");
  assert.equal(s[2]!.posicaoEx, 1);
});

console.log("sessao-montagem: testes definidos");
