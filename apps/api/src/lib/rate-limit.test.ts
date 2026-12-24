import { test } from "node:test";
import assert from "node:assert/strict";
import { checarLimite, registrarFalha } from "./rate-limit.js";

test("bloqueia no máximo da chave, sem afetar outra", () => {
  for (let i = 0; i < 5; i++) registrarFalha("conta:a", 1000, 5);
  assert.equal(checarLimite("conta:a", 1001).permitido, false);
  assert.equal(checarLimite("conta:b", 1001).permitido, true);
});

test("cada chave tem o próprio máximo", () => {
  for (let i = 0; i < 49; i++) registrarFalha("ip:x", 1000, 50);
  assert.equal(checarLimite("ip:x", 1001).permitido, true);
  registrarFalha("ip:x", 1001, 50);
  assert.equal(checarLimite("ip:x", 1002).permitido, false);
});
