import { test } from "node:test";
import assert from "node:assert/strict";
import { acaoVoltar } from "./botao-voltar.ts";

test("volta uma tela quando há histórico", () => {
  assert.equal(acaoVoltar("/exercicios/bodyweight-squat", true), "voltar");
});

test("minimiza na tela inicial, mesmo com histórico", () => {
  assert.equal(acaoVoltar("/", true), "minimizar");
});

test("minimiza sem histórico", () => {
  assert.equal(acaoVoltar("/mais", false), "minimizar");
});

test("corrida em andamento minimiza: sair da página pararia o GPS", () => {
  assert.equal(acaoVoltar("/corrida/ativa", true), "minimizar");
});
