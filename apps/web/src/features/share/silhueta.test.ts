import { test } from "node:test";
import assert from "node:assert/strict";
import { projetarPontos } from "./silhueta.ts";

test("projetarPontos: <2 pontos => string vazia", () => {
  assert.equal(projetarPontos([], 100, 100, 10), "");
  assert.equal(projetarPontos([{ lat: 1, lng: 1 }], 100, 100, 10), "");
});

test("projetarPontos: enquadra dentro de [pad, dim-pad]", () => {
  const pts = [{ lat: 0, lng: 0 }, { lat: 0.01, lng: 0.01 }, { lat: 0, lng: 0.02 }];
  const s = projetarPontos(pts, 100, 100, 10);
  const coords = s.split(" ").map((p) => p.split(",").map(Number));
  for (const [x, y] of coords) {
    assert.ok(x! >= 9.9 && x! <= 90.1, `x fora: ${x}`);
    assert.ok(y! >= 9.9 && y! <= 90.1, `y fora: ${y}`);
  }
});

test("projetarPontos: norte fica em cima (lat maior => y menor)", () => {
  const pts = [{ lat: 0, lng: 0 }, { lat: 0.02, lng: 0 }];
  const [a, b] = projetarPontos(pts, 100, 100, 10).split(" ").map((p) => Number(p.split(",")[1]));
  assert.ok(b! < a!, "ponto mais ao norte deveria ter y menor");
});
