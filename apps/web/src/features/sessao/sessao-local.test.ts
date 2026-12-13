import { test } from "node:test";
import assert from "node:assert/strict";
import { reordenarExerciciosNaSessao } from "./sessao-local.ts";
import type { SessaoExecucao } from "@hercules/shared";

const base: SessaoExecucao = {
  id: "s1", rotinaId: "r1", rotinaNome: "T", status: "em_andamento", iniciadaEm: "2026-06-18T10:00:00Z",
  exercicios: [
    { rotinaExercicioId: "a", exercicioId: "ea", descansoSeg: 90, exercicio: { id: "ea", nome: "A", grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
    { rotinaExercicioId: "b", exercicioId: "eb", descansoSeg: 90, exercicio: { id: "eb", nome: "B", grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
    { rotinaExercicioId: "c", exercicioId: "ec", descansoSeg: 90, exercicio: { id: "ec", nome: "C", grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
  ],
};

test("reordenarExerciciosNaSessao: aplica a nova ordem", () => {
  const out = reordenarExerciciosNaSessao(base, ["c", "a", "b"]);
  assert.deepEqual(out.exercicios.map((e) => e.rotinaExercicioId), ["c", "a", "b"]);
});

test("reordenarExerciciosNaSessao: não muta o original", () => {
  reordenarExerciciosNaSessao(base, ["b", "a", "c"]);
  assert.deepEqual(base.exercicios.map((e) => e.rotinaExercicioId), ["a", "b", "c"]);
});

test("reordenarExerciciosNaSessao: ordem incompleta => sessão inalterada", () => {
  const out = reordenarExerciciosNaSessao(base, ["b", "a"]); // falta "c"
  assert.deepEqual(out.exercicios.map((e) => e.rotinaExercicioId), ["a", "b", "c"]);
});
