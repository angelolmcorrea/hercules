// Testa a montagem local (pura) da sessão offline. Roda com tsx.
import assert from "node:assert/strict";
import type { RotinaDetalhe } from "@hercules/shared";
import { montarSessaoLocal, aplicarPatchSerie, adicionarSerieNaSessao, removerSerieDaSessao } from "../src/features/sessao/sessao-local.ts";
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
      exercicio: { id: "ex1", nome: "Supino", grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 60, origem: "catalogo", criadoEm: "" },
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

const montar = (cargas: Record<string, number[]>) =>
  montarSessaoLocal(
    "sess1",
    rotina,
    montarSeriesDaFicha(rotina.exercicios.map((re) => ({ id: re.id, exercicioId: re.exercicioId, exercicio: { nome: re.exercicio.nome }, posicao: re.posicao, seriesAlvo: re.seriesAlvo, repsAlvo: re.repsAlvo, pesoAlvo: re.pesoAlvo })), cargas, novo),
    cargas,
  );

t("aplicarPatchSerie atualiza a série certa (peso/reps), preserva as outras e é imutável", () => {
  const sessao = montar({ ex1: [42, 44] });
  const sid = sessao.exercicios[0]!.series[0]!.id;
  const out = aplicarPatchSerie(sessao, sid, { peso: 55, reps: 10 });
  assert.equal(out.exercicios[0]!.series[0]!.peso, 55);
  assert.equal(out.exercicios[0]!.series[0]!.reps, 10);
  assert.equal(out.exercicios[0]!.series[1]!.peso, sessao.exercicios[0]!.series[1]!.peso); // outra série intacta
  assert.equal(sessao.exercicios[0]!.series[0]!.reps, null); // original não mutado
  assert.notEqual(out, sessao);
});

t("aplicarPatchSerie: peso null limpa; série inexistente não altera nada", () => {
  const sessao = montar({ ex1: [42, 44] });
  const sid = sessao.exercicios[0]!.series[0]!.id;
  assert.equal(aplicarPatchSerie(sessao, sid, { peso: null }).exercicios[0]!.series[0]!.peso, null);
  assert.deepEqual(aplicarPatchSerie(sessao, "naoexiste", { peso: 99 }), sessao);
});

t("aplicarPatchSerie aplica aquecimento e concluida", () => {
  const sessao = montar({});
  const sid = sessao.exercicios[0]!.series[0]!.id;
  const out = aplicarPatchSerie(sessao, sid, { aquecimento: true, concluida: true });
  assert.equal(out.exercicios[0]!.series[0]!.aquecimento, true);
  assert.equal(out.exercicios[0]!.series[0]!.concluida, true);
});

t("adicionarSerieNaSessao acrescenta a série ao exercício certo (imutável)", () => {
  const sessao = montar({ ex1: [42, 44] });
  const nova = { id: "nova1", numSerie: 3, repsAlvo: "8", reps: null, peso: 50, rpe: null, aquecimento: false, concluida: false };
  const out = adicionarSerieNaSessao(sessao, "re1", nova);
  assert.equal(out.exercicios[0]!.series.length, sessao.exercicios[0]!.series.length + 1);
  assert.equal(out.exercicios[0]!.series.at(-1)!.id, "nova1");
  assert.equal(sessao.exercicios[0]!.series.length, 2); // original não mutado
});
t("adicionarSerieNaSessao em rotinaExercicioId inexistente não altera nada", () => {
  const sessao = montar({});
  const nova = { id: "x", numSerie: 1, repsAlvo: "", reps: null, peso: null, rpe: null, aquecimento: false, concluida: false };
  assert.deepEqual(adicionarSerieNaSessao(sessao, "naoexiste", nova), sessao);
});

t("removerSerieDaSessao tira a série e renumera as restantes (imutável)", () => {
  const sessao = montar({ ex1: [42, 44] });
  const ex0 = sessao.exercicios[0]!;
  const idRemover = ex0.series[0]!.id;
  const out = removerSerieDaSessao(sessao, "re1", idRemover);
  const exOut = out.exercicios[0]!;
  assert.equal(exOut.series.length, ex0.series.length - 1);
  assert.equal(exOut.series.some((s) => s.id === idRemover), false);
  assert.deepEqual(exOut.series.map((s) => s.numSerie), [1]); // renumerado
  assert.equal(sessao.exercicios[0]!.series.length, 2); // original intacto
});
t("removerSerieDaSessao com série inexistente não altera nada", () => {
  const sessao = montar({});
  assert.deepEqual(removerSerieDaSessao(sessao, "re1", "naoexiste"), sessao);
});

console.log(`\n${ok} testes OK`);
