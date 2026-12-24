import { test } from "node:test";
import assert from "node:assert/strict";
import { chavesDaConta, mudouDeDono, temPendencia } from "./dados-locais.ts";

test("apaga o que é da conta e mantém o que é do aparelho", () => {
  const todas = ["hercules.fila", "hercules.sessao-local", "hercules.descanso", "hercules.corrida.abc", "hercules.auth", "hercules.tokenNativo", "hercules.alarme-exato.dispensado", "outra"];
  assert.deepEqual(chavesDaConta(todas), ["hercules.fila", "hercules.sessao-local", "hercules.descanso", "hercules.corrida.abc"]);
});

test("só limpa quando havia outro dono", () => {
  assert.equal(mudouDeDono(null, "a"), false);
  assert.equal(mudouDeDono("a", "a"), false);
  assert.equal(mudouDeDono("a", "b"), true);
});

test("pendência: fila com algo a enviar ou corrida não salva", () => {
  const vazia = { criar: null, novasSeries: {}, remocoes: [], ordem: null, series: {}, concluir: null };
  assert.equal(temPendencia(vazia, ["hercules.fila"]), false);
  assert.equal(temPendencia(vazia, ["hercules.corrida.abc"]), true);
  assert.equal(temPendencia({ ...vazia, series: { s1: { reps: 1 } } }, []), true);
  assert.equal(temPendencia({ ...vazia, concluir: "s" }, []), true);
});
