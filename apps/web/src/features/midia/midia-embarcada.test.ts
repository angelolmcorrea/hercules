import { test } from "node:test";
import assert from "node:assert/strict";
import { definirEmbarcada, estaEmbarcada, validarLista } from "./midia-embarcada.ts";

test("sem lista, nada está embarcado (site e iOS)", () => {
  assert.equal(estaEmbarcada("/exercicios-media/kit/a.mp4"), false);
});

test("só o que está na lista vem do pacote", () => {
  definirEmbarcada(["/exercicios-media/kit/a.mp4"]);
  assert.equal(estaEmbarcada("/exercicios-media/kit/a.mp4"), true);
  assert.equal(estaEmbarcada("/exercicios-media/kit/novo.mp4"), false);
  definirEmbarcada([]);
});

test("lista malformada vira vazia, e tudo vem do servidor", () => {
  assert.deepEqual(validarLista({ a: 1 }), []);
  assert.deepEqual(validarLista(["/a", 3]), ["/a"]);
});
