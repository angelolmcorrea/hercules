import { test } from "node:test";
import assert from "node:assert/strict";
import { haversineM, distanciaTotalM, paceSegPorKm, formatarPace } from "./corrida.js";

test("haversineM: pontos iguais => 0", () => {
  assert.equal(haversineM(-23.5505, -46.6333, -23.5505, -46.6333), 0);
});

test("haversineM: ~1 grau de latitude ~= 111km", () => {
  const d = haversineM(0, 0, 1, 0);
  assert.ok(Math.abs(d - 111_195) < 500, `esperado ~111km, veio ${d}`);
});

test("distanciaTotalM: soma segmentos contíguos", () => {
  const pts = [
    { lat: 0, lng: 0, segmento: 0 },
    { lat: 0, lng: 0.001, segmento: 0 },
    { lat: 0, lng: 0.002, segmento: 0 },
  ];
  const d = distanciaTotalM(pts);
  const passo = haversineM(0, 0, 0, 0.001);
  assert.ok(Math.abs(d - passo * 2) < 0.01, `esperado 2 passos, veio ${d}`);
});

test("distanciaTotalM: NÃO soma o salto entre segmentos diferentes (gap)", () => {
  // dois trechos iguais separados por um gap grande de longitude
  const semGap = distanciaTotalM([
    { lat: 0, lng: 0, segmento: 0 },
    { lat: 0, lng: 0.001, segmento: 0 },
    { lat: 0, lng: 0.5, segmento: 0 },
    { lat: 0, lng: 0.501, segmento: 0 },
  ]);
  const comGap = distanciaTotalM([
    { lat: 0, lng: 0, segmento: 0 },
    { lat: 0, lng: 0.001, segmento: 0 },
    { lat: 0, lng: 0.5, segmento: 1 }, // novo segmento: salto não conta
    { lat: 0, lng: 0.501, segmento: 1 },
  ]);
  assert.ok(comGap < semGap, "gap deveria reduzir a distância");
  const passo = haversineM(0, 0, 0, 0.001);
  assert.ok(Math.abs(comGap - passo * 2) < 0.01, `gap: esperado 2 passos, veio ${comGap}`);
});

test("paceSegPorKm: 10km em 1h => 360 s/km", () => {
  assert.equal(paceSegPorKm(10_000, 3600), 360);
});

test("paceSegPorKm: distância/tempo insuficiente => null", () => {
  assert.equal(paceSegPorKm(0, 3600), null);
  assert.equal(paceSegPorKm(1000, 0), null);
});

test("formatarPace: 360 s/km => 6:00; null => --", () => {
  assert.equal(formatarPace(360), "6:00");
  assert.equal(formatarPace(330), "5:30");
  assert.equal(formatarPace(null), "--");
});
