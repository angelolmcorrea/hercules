import { test } from "node:test";
import assert from "node:assert/strict";
import { melhorSerie, resumirTreino } from "./resumo.ts";
import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

const S = (p: Partial<SerieRegistrada>): SerieRegistrada => ({
  id: "x", numSerie: 1, repsAlvo: "", reps: 10, peso: 50, rpe: null, aquecimento: false, concluida: true, ...p,
});
const EX = (nome: string, series: SerieRegistrada[]): ExercicioSessao => ({
  rotinaExercicioId: "re", exercicioId: "e", descansoSeg: 90,
  exercicio: { id: "e", nome, grupoMuscular: null, descricao: "", demoImagens: [], demoVideoUrl: null, thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" },
  series, ultimaVez: [],
});

test("melhorSerie: maior peso; empate -> mais reps; ignora aquecimento/nao-concluida/nulos", () => {
  assert.deepEqual(melhorSerie([S({ peso: 50, reps: 8 }), S({ peso: 60, reps: 5 })]), { peso: 60, reps: 5 });
  assert.deepEqual(melhorSerie([S({ peso: 60, reps: 5 }), S({ peso: 60, reps: 8 })]), { peso: 60, reps: 8 });
  assert.equal(melhorSerie([S({ peso: 100, reps: 3, aquecimento: true }), S({ peso: 40, reps: 10 })])?.peso, 40);
  assert.equal(melhorSerie([S({ concluida: false, peso: 99, reps: 9 })]), null);
  assert.equal(melhorSerie([S({ peso: null, reps: null })]), null);
});

test("resumirTreino: volume e series das validas; nSeries = todas; melhor por exercicio", () => {
  const r = resumirTreino([
    EX("Supino", [S({ peso: 80, reps: 8 }), S({ peso: 80, reps: 6 }), S({ peso: 50, reps: 12, aquecimento: true })]),
    EX("Crucifixo", [S({ peso: 20, reps: 12 })]),
  ]);
  assert.equal(r.series, 3); // 2 validas do supino + 1 do crucifixo
  assert.equal(r.volume, 80 * 8 + 80 * 6 + 20 * 12); // aquecimento fora
  assert.equal(r.exercicios[0]!.nSeries, 3); // todas as series registradas
  assert.deepEqual(r.exercicios[0]!.melhor, { peso: 80, reps: 8 });
});
