import { test } from "node:test";
import assert from "node:assert/strict";
import { idParaNumero } from "./id-numerico.ts";

test("idParaNumero: mesmo id sempre gera o mesmo numero", () => {
  assert.equal(idParaNumero("01HXYZDESCANSO"), idParaNumero("01HXYZDESCANSO"));
});

test("idParaNumero: ids diferentes geram numeros diferentes", () => {
  assert.notEqual(idParaNumero("01HXYZAAAA"), idParaNumero("01HXYZBBBB"));
});

test("idParaNumero: sempre nao-negativo", () => {
  assert.ok(idParaNumero("qualquer-coisa-de-tamanho-variado-0123456789") >= 0);
});
