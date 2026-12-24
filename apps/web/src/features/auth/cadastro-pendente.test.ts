import { test } from "node:test";
import assert from "node:assert/strict";
import { lerPendente } from "./cadastro-pendente.ts";

const p = { tipo: "cadastro", pedido: "abc", email: "a@x.com", expiraEm: 2000 };
test("retoma o pedido dentro do prazo", () => assert.deepEqual(lerPendente(JSON.stringify(p), 1000), p));
test("ignora vencido, corrompido e vazio", () => {
  for (const ruim of [JSON.stringify(p), "{", null, "{}"]) assert.equal(lerPendente(ruim, 3000), null);
});
