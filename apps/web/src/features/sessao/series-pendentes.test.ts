import { test } from "node:test";
import assert from "node:assert/strict";
import { contarSeriesPendentes } from "./series-pendentes.ts";
import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

function serie(id: string, concluida: boolean): SerieRegistrada {
  return { id, numSerie: 1, repsAlvo: "", reps: null, peso: null, rpe: null, aquecimento: false, concluida };
}

function exercicio(series: SerieRegistrada[]): ExercicioSessao {
  return {
    rotinaExercicioId: "re1",
    exercicioId: "ex1",
    descansoSeg: 90,
    exercicio: { id: "ex1", nome: "Supino", grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" },
    series,
    ultimaVez: [],
  };
}

test("contarSeriesPendentes: sem exercícios -> 0", () => {
  assert.equal(contarSeriesPendentes([], {}), 0);
});

test("contarSeriesPendentes: todas concluídas no servidor -> 0", () => {
  const exs = [exercicio([serie("a", true), serie("b", true)])];
  assert.equal(contarSeriesPendentes(exs, {}), 0);
});

test("contarSeriesPendentes: nenhuma concluída -> total de séries", () => {
  const exs = [exercicio([serie("a", false), serie("b", false), serie("c", false)])];
  assert.equal(contarSeriesPendentes(exs, {}), 3);
});

test("contarSeriesPendentes: 'feitas' local marcando true sobrescreve concluida=false do servidor", () => {
  const exs = [exercicio([serie("a", false), serie("b", false)])];
  assert.equal(contarSeriesPendentes(exs, { a: true }), 1);
});

test("contarSeriesPendentes: 'feitas' local marcando false sobrescreve concluida=true do servidor", () => {
  const exs = [exercicio([serie("a", true)])];
  assert.equal(contarSeriesPendentes(exs, { a: false }), 1);
});

test("contarSeriesPendentes: soma entre múltiplos exercícios", () => {
  const exs = [exercicio([serie("a", true), serie("b", false)]), exercicio([serie("c", false)])];
  assert.equal(contarSeriesPendentes(exs, {}), 2);
});
