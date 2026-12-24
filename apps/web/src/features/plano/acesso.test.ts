import { test } from "node:test";
import assert from "node:assert/strict";
import type { Plano, Rotina, RotinaDetalhe, TreinoComFichas } from "@hercules/shared";
import { bloqueada, comCadeados, editavel, limitesDoTreino, montarAcesso, paraTreinar } from "./acesso.ts";

const agora = new Date("2027-01-10T12:00:00Z");
const f = (id: string, pronta: boolean): Rotina => ({ id, treinoId: "t", nome: id, posicao: 0, diasSemana: [], pronta, bloqueada: false, criadoEm: "", atualizadoEm: "" });
const t = (...fichas: Rotina[]): TreinoComFichas[] => [{ id: "t", nome: "t", posicao: 0, ativo: true, criadoEm: "", atualizadoEm: "", fichas }];
const gratis: Plano = { completo: false, origem: "gratis", validade: null, renova: false, estado: null, periodo: null, fichaLivreId: null, faltaEscolher: false };
const vencida: Plano = { ...gratis, completo: true, origem: "assinatura", estado: "ativa", validade: "2027-01-01T00:00:00Z" };
const det = (r: Rotina, n: number): RotinaDetalhe => ({ ...r, exercicios: Array.from({ length: n }, (_, i) => ({ id: `e${i}`, bloqueado: false }) as RotinaDetalhe["exercicios"][number]) });

test("sem plano guardado não inventa limite", () => assert.equal(montarAcesso(null, undefined, agora).completo, true));
test("assinatura vencida offline: cadeado volta mesmo com a cópia antiga da ficha", () => {
  const a = montarAcesso(vencida, t(f("p", true), f("a", false), f("b", false)), agora);
  assert.deepEqual([a.completo, a.plano.faltaEscolher], [false, true]);
  assert.equal(bloqueada(a, f("a", false)), true);
  assert.deepEqual(comCadeados(a, det(f("p", true), 4)).exercicios.map((e) => e.bloqueado), [false, false, true, true]);
  assert.equal(paraTreinar(a, det(f("a", false), 4)), null);
  assert.equal(paraTreinar(a, det(f("p", true), 4))?.exercicios.length, 2);
});
test("voltou a assinar: cópia antiga com cadeado não bloqueia", () => {
  const a = montarAcesso({ ...vencida, validade: "2027-02-01T00:00:00Z" }, t(f("a", false), f("b", false)), agora);
  assert.equal(bloqueada(a, { ...f("a", false), bloqueada: true }), false);
  assert.equal(paraTreinar(a, { ...det(f("p", true), 4) })?.exercicios.length, 4);
});
test("ficha escolhida fica livre; apagada, escolhe de novo", () => {
  const p = { ...gratis, fichaLivreId: "a" };
  const a = montarAcesso(p, t(f("a", false), f("b", false)), agora);
  assert.deepEqual([bloqueada(a, f("a", false)), bloqueada(a, f("b", false)), editavel(a, f("a", false))], [false, true, true]);
  assert.equal(montarAcesso(p, t(f("b", false), f("c", false)), agora).plano.faltaEscolher, true);
});
test("ficha guardada por versão antiga, sem os campos novos, conta como própria", () => {
  const antiga = { ...f("x", false), pronta: undefined, bloqueada: undefined } as unknown as Rotina;
  assert.equal(editavel(montarAcesso(gratis, t(antiga), agora), antiga), true);
});
test("limites durante o treino", () => {
  const a = montarAcesso(gratis, t(f("p", true), f("a", false)), agora);
  assert.deepEqual(limitesDoTreino(a, f("p", true), 2, 2), { series: false, exercicio: false });
  assert.deepEqual(limitesDoTreino(a, f("p", true), 5, 2), { series: true, exercicio: false });
  assert.deepEqual(limitesDoTreino(a, f("a", false), 9, 2), { series: true, exercicio: true });
  assert.deepEqual(limitesDoTreino(a, undefined, 1, 2), { series: true, exercicio: true });
  const duas = montarAcesso(gratis, t(f("a", false), f("b", false)), agora);
  assert.deepEqual(limitesDoTreino(duas, f("a", false), 3, 2), { series: true, exercicio: false });
});
