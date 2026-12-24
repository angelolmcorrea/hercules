import { test } from "node:test";
import assert from "node:assert/strict";
import { codigoConfere, gerarCodigo, hashCodigo, normalizarEmail, normalizarNome } from "./conta-regras.js";

test("normalizarEmail tira espaços e maiúsculas, e recusa inválido", () => {
  assert.equal(normalizarEmail("  Ana@Exemplo.COM "), "ana@exemplo.com");
  for (const ruim of ["", "ana", "ana@", "@x.com", "a b@x.com", "ana@x", "a@x.com\nBcc: b@x.com", "a@x.com,b@x.com", 5, null, `${"a".repeat(250)}@x.com`]) {
    assert.equal(normalizarEmail(ruim), null, String(ruim));
  }
});

test("normalizarNome aceita 1 a 60 caracteres e junta espaços", () => {
  assert.equal(normalizarNome("  Ana   Maria "), "Ana Maria");
  assert.equal(normalizarNome("   "), null);
  assert.equal(normalizarNome("a".repeat(61)), null);
  assert.equal(normalizarNome(3), null);
});

test("gerarCodigo tem sempre 6 dígitos", () => {
  for (let i = 0; i < 500; i++) assert.match(gerarCodigo(), /^\d{6}$/);
});

test("o código só confere com o mesmo pedido e o mesmo segredo", () => {
  const h = hashCodigo("segredo", "pedido-1", "123456");
  assert.equal(codigoConfere("segredo", "pedido-1", "123456", h), true);
  assert.equal(codigoConfere("segredo", "pedido-2", "123456", h), false);
  assert.equal(codigoConfere("outro", "pedido-1", "123456", h), false);
  assert.equal(codigoConfere("segredo", "pedido-1", "654321", h), false);
});
