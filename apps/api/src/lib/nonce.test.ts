import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarNonce, nonceValido } from "./nonce.js";

test("nonce vale 10 minutos e só com o mesmo segredo", () => {
  const n = gerarNonce("s", 1_000_000);
  assert.equal(nonceValido("s", n, 1_000_000 + 9 * 60_000), true);
  assert.equal(nonceValido("s", n, 1_000_000 + 11 * 60_000), false);
  assert.equal(nonceValido("outro", n, 1_000_000), false);
});

test("nonce alterado ou malformado não vale", () => {
  const n = gerarNonce("s", 1_000_000);
  for (const ruim of ["", "a.b", "a.b.c", n.replace(/^\d+/, "9999999999999"), `${n}x`]) assert.equal(nonceValido("s", ruim, 1_000_000), false, ruim);
});
