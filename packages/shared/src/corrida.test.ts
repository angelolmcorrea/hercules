import { test } from "node:test";
import assert from "node:assert/strict";
import { haversineM, distanciaTotalM, paceSegPorKm, formatarPace, paceEntrePontos, corDoPace } from "./corrida.js";
import type { CorridaPonto } from "./corrida.js";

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

// --- paceEntrePontos ---

const pt = (seg: number, lat: number, lng: number, tMs: number): CorridaPonto => ({
  seq: 0, segmento: seg, lat, lng, tMs,
});

test("paceEntrePontos: segmentos diferentes => null (gap)", () => {
  assert.equal(paceEntrePontos(pt(0, 0, 0, 0), pt(1, 0, 0.001, 30_000)), null);
});

test("paceEntrePontos: distância < 1m => null", () => {
  assert.equal(paceEntrePontos(pt(0, 0, 0, 0), pt(0, 0, 0, 30_000)), null);
});

test("paceEntrePontos: tMs não avançou => null", () => {
  assert.equal(paceEntrePontos(pt(0, 0, 0, 1000), pt(0, 0, 0.001, 1000)), null);
});

test("paceEntrePontos: ~111m em 30s => ~270 s/km (4:30/km)", () => {
  // 0.001 grau de longitude no equador ~= 111.195m
  const pace = paceEntrePontos(pt(0, 0, 0, 0), pt(0, 0, 0.001, 30_000));
  assert.ok(pace !== null && Math.abs(pace - 270) < 5, `esperado ~270 s/km, veio ${pace}`);
});

// --- corDoPace ---

test("corDoPace: < 270 s/km (rápido) => verde escuro", () => {
  assert.equal(corDoPace(200), "#15803d");
  assert.equal(corDoPace(269), "#15803d");
});

test("corDoPace: 270–329 s/km (bom) => verde", () => {
  assert.equal(corDoPace(270), "#22c55e");
  assert.equal(corDoPace(300), "#22c55e");
  assert.equal(corDoPace(329), "#22c55e");
});

test("corDoPace: 330–389 s/km (médio) => amarelo", () => {
  assert.equal(corDoPace(330), "#eab308");
  assert.equal(corDoPace(360), "#eab308");
});

test("corDoPace: 390–479 s/km (lento) => laranja", () => {
  assert.equal(corDoPace(390), "#f97316");
  assert.equal(corDoPace(420), "#f97316");
});

test("corDoPace: >= 480 s/km (muito lento) => vermelho", () => {
  assert.equal(corDoPace(480), "#ef4444");
  assert.equal(corDoPace(600), "#ef4444");
});
