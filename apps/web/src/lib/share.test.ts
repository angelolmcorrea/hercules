import { test } from "node:test";
import assert from "node:assert/strict";
import { ehCancelamento, somenteBase64 } from "./share.ts";

test("somenteBase64 tira o prefixo da data URL", () => {
  assert.equal(somenteBase64("data:image/png;base64,QUJD"), "QUJD");
});

test("cancelar a folha não é erro", () => {
  assert.equal(ehCancelamento(new Error("Share canceled")), true);
  assert.equal(ehCancelamento(Object.assign(new Error("x"), { name: "AbortError" })), true);
});

test("falha de verdade é erro", () => {
  assert.equal(ehCancelamento(new Error("File not found")), false);
});
