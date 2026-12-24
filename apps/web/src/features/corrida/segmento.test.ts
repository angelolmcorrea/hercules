import { test } from "node:test";
import assert from "node:assert/strict";
import { esconderInterrompeGps } from "./segmento.ts";

test("no navegador, esconder a página para o GPS e abre segmento novo", () => {
  assert.equal(esconderInterrompeGps(false), true);
});

test("no app nativo o GPS segue com a tela apagada: não abre segmento", () => {
  assert.equal(esconderInterrompeGps(true), false);
});
