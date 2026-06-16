// Testa a montagem local (pura) da sessão offline. Roda com tsx.
import assert from "node:assert/strict";
import type { RotinaDetalhe } from "@hercules/shared";
import { montarSessaoLocal } from "../src/features/sessao/sessao-local.ts";
import { montarSeriesDaFicha } from "@hercules/shared";

let ok = 0;
function t(nome: string, fn: () => void): void {
  try { fn(); ok++; console.log("OK  ", nome); }
  catch (e) { console.log("FALHA", nome, (e as Error).message); process.exitCode = 1; }
}

const rotina = {
  id: "r1", nome: "Peito", posicao: 0, diasSemana: [1], criadoEm: "", atualizadoEm: "",
  exercicios: [
    {
      id: "re1", rotinaId: "r1", exercicioId: "ex1", posicao: 0,
      seriesAlvo: 2, repsAlvo: "8", descansoSeg: 120, pesoAlvo: 40,
      exercicio: { id: "ex1", nome: "Supino", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 60, origem: "catalogo", criadoEm: "" },
    },
  ],
} satisfies RotinaDetalhe;

let n = 0;
const novo = () => `id${++n}`;

t("monta SessaoExecucao com status em_andamento e o id dado", () => {
  const series = montarSeriesDaFicha(rotina.exercicios.map((re) => ({ id: re.id, exercicioId: re.exercicioId, exercicio: { nome: re.exercicio.nome }, posicao: re.posicao, seriesAlvo: re.seriesAlvo, repsAlvo: re.repsAlvo, pesoAlvo: re.pesoAlvo })), { ex1: [42, 44] }, novo);
  const s = montarSessaoLocal("sess1", rotina, series, { ex1: [42, 44] });
  assert.equal(s.id, "sess1");
  assert.equal(s.status, "em_andamento");
  assert.equal(s.rotinaId, "r1");
  assert.equal(s.rotinaNome, "Peito");
  assert.equal(s.exercicios.length, 1);
});

t("descansoSeg usa o do vínculo; ultimaVez vem das cargas; séries mapeadas", () => {
  const series = montarSeriesDaFicha(rotina.exercicios.map((re) => ({ id: re.id, exercicioId: re.exercicioId, exercicio: { nome: re.exercicio.nome }, posicao: re.posicao, seriesAlvo: re.seriesAlvo, repsAlvo: re.repsAlvo, pesoAlvo: re.pesoAlvo })), { ex1: [42, 44] }, novo);
  const ex = montarSessaoLocal("sess1", rotina, series, { ex1: [42, 44] }).exercicios[0]!;
  assert.equal(ex.descansoSeg, 120);
  assert.deepEqual(ex.ultimaVez, [42, 44]);
  assert.equal(ex.series.length, 2);
  assert.equal(ex.series[0]!.concluida, false);
  assert.equal(ex.series[0]!.peso, 42);
  assert.equal(ex.series[0]!.reps, null);
});

console.log(`\n${ok} testes OK`);
