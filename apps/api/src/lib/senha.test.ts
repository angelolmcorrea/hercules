import { test } from "node:test";
import assert from "node:assert/strict";
import { erroDaSenhaNova, hashSenha, verificarSenha } from "./senha.js";

test("hashSenha gera formato scrypt e verificarSenha confere", async () => {
  const h = await hashSenha("142536");
  assert.match(h, /^scrypt\$\d+\$\d+\$\d+\$[^$]+\$[^$]+$/);
  assert.equal(await verificarSenha("142536", h), true);
  assert.equal(await verificarSenha("errada", h), false);
});

test("hashes do mesmo texto diferem (salt aleatório)", async () => {
  assert.notEqual(await hashSenha("x"), await hashSenha("x"));
});

test("verificarSenha rejeita formato inválido sem lançar", async () => {
  assert.equal(await verificarSenha("x", "lixo"), false);
  assert.equal(await verificarSenha("x", ""), false);
});

test("senha nova: de 8 a 128 caracteres", () => {
  assert.equal(erroDaSenhaNova("12345678"), null);
  for (const ruim of ["1234567", "x".repeat(129), undefined, 12345678]) assert.ok(erroDaSenhaNova(ruim));
});
