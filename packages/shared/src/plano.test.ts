import { test } from "node:test";
import assert from "node:assert/strict";
import { assinaturaVale, exercicioBloqueado, fichaBloqueada, planoGuardado, podeCriarFicha, podeEditarFicha, type Acesso, type Plano } from "./plano.ts";

const dia = 24 * 60 * 60 * 1000;
const agora = new Date("2027-01-10T12:00:00Z");
const em = (d: number): Date => new Date(agora.getTime() + d * dia);
const gratis = (proprias: number, fichaLivreId: string | null = null): Acesso => ({ completo: false, proprias, fichaLivreId });
const completo: Acesso = { completo: true, proprias: 9, fichaLivreId: null };
const pronta = { id: "p", pronta: true }, propria = { id: "a", pronta: false };

test("ativa vale até 3 dias depois da validade", () => {
  assert.equal(assinaturaVale({ estado: "ativa", validade: em(1) }, agora), true);
  assert.equal(assinaturaVale({ estado: "ativa", validade: em(-2.9) }, agora), true);
  assert.equal(assinaturaVale({ estado: "ativa", validade: em(-3) }, agora), false);
  assert.equal(assinaturaVale({ estado: "tolerancia", validade: em(-1) }, agora), true);
});
test("cancelada vale só até a validade", () => {
  assert.equal(assinaturaVale({ estado: "cancelada", validade: em(1) }, agora), true);
  assert.equal(assinaturaVale({ estado: "cancelada", validade: em(-0.01) }, agora), false);
});
test("pendente, suspensa, pausada e encerrada não valem, nem com validade futura", () => {
  for (const estado of ["pendente", "suspensa", "pausada", "encerrada"] as const) assert.equal(assinaturaVale({ estado, validade: em(9) }, agora), false);
  assert.equal(assinaturaVale({ estado: "ativa", validade: null }, agora), false);
});
test("ficha pronta no grátis: 2 exercícios, sem edição", () => {
  assert.deepEqual([0, 1, 2, 7].map((i) => exercicioBloqueado(gratis(0), pronta, i)), [false, false, true, true]);
  assert.equal(podeEditarFicha(gratis(0), pronta), false);
  assert.equal(fichaBloqueada(gratis(5), pronta), false);
});
test("ficha própria no grátis: uma livre; com mais, só a escolhida", () => {
  assert.equal(exercicioBloqueado(gratis(1), propria, 20), false);
  assert.equal(podeEditarFicha(gratis(1), propria), true);
  assert.equal(fichaBloqueada(gratis(2), propria), true);
  assert.equal(fichaBloqueada(gratis(2, "a"), propria), false);
  assert.equal(podeEditarFicha(gratis(2, "b"), propria), false);
  assert.deepEqual([0, 1, 2].map((n) => podeCriarFicha(gratis(n))), [true, false, false]);
});
test("completo não tem limite", () => {
  assert.equal(exercicioBloqueado(completo, pronta, 9), false);
  assert.equal(fichaBloqueada(completo, propria), false);
  assert.equal(podeEditarFicha(completo, pronta), true);
  assert.equal(podeCriarFicha(completo), true);
});
test("plano guardado: assinatura vence offline depois de 3 dias; cortesia não", () => {
  const p: Plano = { completo: true, origem: "assinatura", validade: em(-2).toISOString(), renova: true, estado: "ativa", periodo: "mensal", fichaLivreId: null, faltaEscolher: false };
  assert.equal(planoGuardado(p, agora).completo, true);
  assert.equal(planoGuardado({ ...p, validade: em(-4).toISOString() }, agora).completo, false);
  assert.equal(planoGuardado({ ...p, origem: "cortesia", validade: null }, agora).completo, true);
});
