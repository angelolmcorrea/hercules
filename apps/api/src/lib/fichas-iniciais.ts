// Sugestão geral para iniciantes. Mudança de conteúdo passa pela revisão do Angelo.
export type DiasIniciais = 2 | 3 | 4;
export interface FichaInicial { nome: string; dias: number[]; exercicios: string[] } // 0 = domingo

export const FICHAS_INICIAIS: Record<DiasIniciais, FichaInicial[]> = {
  2: [
    { nome: "Corpo inteiro A", dias: [1], exercicios: ["machine-leg-press", "machine-chest-press", "machine-pulldown", "seated-leg-curl", "machine-lateral-raise", "crunches"] },
    { nome: "Corpo inteiro B", dias: [4], exercicios: ["dumbbell-goblet-squat", "chest-supported-dumbbell-row", "selectorized-overhead-press-machine", "machine-hip-thrust", "dumbbell-curl", "cable-rope-pushdown"] },
  ],
  3: [
    { nome: "A - Peito, ombro e tríceps", dias: [1], exercicios: ["machine-chest-press", "dumbbell-incline-bench-press", "selectorized-overhead-press-machine", "machine-lateral-raise", "cable-rope-pushdown"] },
    { nome: "B - Costas e bíceps", dias: [3], exercicios: ["machine-pulldown", "chest-supported-dumbbell-row", "reverse-pec-deck", "dumbbell-curl", "dumbbell-hammer-curl"] },
    { nome: "C - Pernas e abdômen", dias: [5], exercicios: ["machine-leg-press", "machine-leg-extension", "seated-leg-curl", "machine-hip-thrust", "standing-calf-raise-machine", "crunches"] },
  ],
  4: [
    { nome: "Superior A", dias: [1], exercicios: ["machine-chest-press", "machine-pulldown", "selectorized-overhead-press-machine", "dumbbell-curl", "cable-rope-pushdown"] },
    { nome: "Inferior A", dias: [2], exercicios: ["machine-leg-press", "seated-leg-curl", "machine-leg-extension", "standing-calf-raise-machine", "crunches"] },
    { nome: "Superior B", dias: [4], exercicios: ["dumbbell-incline-bench-press", "chest-supported-dumbbell-row", "machine-lateral-raise", "reverse-pec-deck", "dumbbell-hammer-curl"] },
    { nome: "Inferior B", dias: [5], exercicios: ["dumbbell-goblet-squat", "machine-hip-thrust", "machine-hip-abduction", "machine-seated-calf-raise", "crunches"] },
  ],
};

const LEVES = new Set(["crunches", "standing-calf-raise-machine", "machine-seated-calf-raise"]);
export function prescricao(id: string): { reps: string; descansoSeg: number } {
  return LEVES.has(id) ? { reps: "15", descansoSeg: 60 } : { reps: "12", descansoSeg: 90 };
}
