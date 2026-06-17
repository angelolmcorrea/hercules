import { test } from "node:test";
import assert from "node:assert/strict";
import { epley, agregarPorSessao, calcularPR, type SerieEvolucao } from "./evolucao.js";

const S = (sessaoId: string, data: string, peso: number, reps: number): SerieEvolucao => ({
  sessaoId, data, peso, reps,
});

test("epley: 100kg x 10 reps => ~133.33", () => {
  assert.ok(Math.abs(epley(100, 10) - 133.3333) < 0.001, `veio ${epley(100, 10)}`);
});

test("epley: 1 rep => o próprio peso", () => {
  assert.ok(Math.abs(epley(80, 1) - 82.6667) < 0.001, `veio ${epley(80, 1)}`);
});

test("agregarPorSessao: 1 ponto por sessão, métricas corretas", () => {
  const pontos = agregarPorSessao([
    S("s1", "2026-06-01T10:00:00Z", 100, 5),
    S("s1", "2026-06-01T10:00:00Z", 80, 10),
  ]);
  assert.equal(pontos.length, 1);
  assert.equal(pontos[0]!.cargaMax, 100);
  assert.equal(pontos[0]!.volume, 100 * 5 + 80 * 10); // 1300
  assert.ok(Math.abs(pontos[0]!.um_rm - epley(100, 5)) < 0.001); // maior Epley = o de 100x5
});

test("agregarPorSessao: ordena por data ascendente", () => {
  const pontos = agregarPorSessao([
    S("s2", "2026-06-10T10:00:00Z", 90, 5),
    S("s1", "2026-06-01T10:00:00Z", 80, 5),
  ]);
  assert.deepEqual(pontos.map((p) => p.sessaoId), ["s1", "s2"]);
});

test("agregarPorSessao: lista vazia => []", () => {
  assert.deepEqual(agregarPorSessao([]), []);
});

test("calcularPR: maior carga vence", () => {
  const pr = calcularPR([S("s1", "2026-06-01T10:00:00Z", 80, 10), S("s2", "2026-06-02T10:00:00Z", 100, 3)]);
  assert.deepEqual(pr, { peso: 100, reps: 3, data: "2026-06-02T10:00:00Z" });
});

test("calcularPR: empate de carga => mais reps vence", () => {
  const pr = calcularPR([S("s1", "2026-06-01T10:00:00Z", 100, 5), S("s2", "2026-06-02T10:00:00Z", 100, 8)]);
  assert.equal(pr!.reps, 8);
});

test("calcularPR: lista vazia => null", () => {
  assert.equal(calcularPR([]), null);
});
