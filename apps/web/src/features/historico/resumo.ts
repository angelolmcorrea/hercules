import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

export interface MelhorSerie { peso: number; reps: number }
export interface ResumoExercicio { nome: string; nSeries: number; melhor: MelhorSerie | null }
export interface ResumoTreinoHist { volume: number; series: number; exercicios: ResumoExercicio[] }

// Serie que conta pra volume/recorde: concluida, de trabalho, com peso/reps > 0.
function valida(s: SerieRegistrada): boolean {
  return s.concluida && !s.aquecimento && s.peso != null && s.peso > 0 && s.reps != null && s.reps > 0;
}

export function melhorSerie(series: SerieRegistrada[]): MelhorSerie | null {
  let m: SerieRegistrada | null = null;
  for (const s of series) {
    if (!valida(s)) continue;
    if (m === null || s.peso! > m.peso! || (s.peso === m.peso && s.reps! > m.reps!)) m = s;
  }
  return m ? { peso: m.peso!, reps: m.reps! } : null;
}

export function resumirTreino(exercicios: ExercicioSessao[]): ResumoTreinoHist {
  let volume = 0;
  let series = 0;
  const exs: ResumoExercicio[] = exercicios.map((ex) => {
    const validas = ex.series.filter(valida);
    volume += validas.reduce((acc, s) => acc + s.peso! * s.reps!, 0);
    series += validas.length;
    return { nome: ex.exercicio.nome, nSeries: ex.series.length, melhor: melhorSerie(ex.series) };
  });
  return { volume, series, exercicios: exs };
}
