import { test } from "node:test";
import assert from "node:assert/strict";
import { hashSenha, verificarSenha } from "./senha.ts";

test("hashSenha gera formato scrypt e verificarSenha confere", () => {
  const h = hashSenha("142536");
  assert.match(h, /^scrypt\$\d+\$\d+\$\d+\$[^$]+\$[^$]+$/);
  assert.equal(verificarSenha("142536", h), true);
  assert.equal(verificarSenha("errada", h), false);
});

test("hashes do mesmo texto diferem (salt aleatório)", () => {
  assert.notEqual(hashSenha("x"), hashSenha("x"));
});

test("verificarSenha rejeita formato inválido sem lançar", () => {
  assert.equal(verificarSenha("x", "lixo"), false);
  assert.equal(verificarSenha("x", ""), false);
});
