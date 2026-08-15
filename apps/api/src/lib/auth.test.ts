import { test } from "node:test";
import assert from "node:assert/strict";
import { lerBearer } from "./auth.js";

test("lerBearer extrai o token de um header Authorization: Bearer válido", () => {
  assert.equal(lerBearer("Bearer abc123"), "abc123");
});

test("lerBearer rejeita header ausente ou sem prefixo Bearer", () => {
  assert.equal(lerBearer(undefined), null);
  assert.equal(lerBearer("Basic abc123"), null);
  assert.equal(lerBearer(""), null);
});

test("lerBearer rejeita 'Bearer ' sem token (só espaço)", () => {
  assert.equal(lerBearer("Bearer "), null);
  assert.equal(lerBearer("Bearer    "), null);
});
