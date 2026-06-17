// Fatia 6 — Evolução: cálculos puros de progressão de carga por exercício.
// Entrada já filtrada (séries concluídas, sem aquecimento, peso/reps > 0).
// Sem dependência de React nem de "agora" (o período é filtrado no SQL).

export interface SerieEvolucao {
  sessaoId: string;
  data: string; // ISO (concluida_em da sessão)
  peso: number; // kg, > 0
  reps: number; // > 0
}

export interface PontoEvolucao {
  sessaoId: string;
  data: string; // ISO
  cargaMax: number; // maior peso da sessão
  um_rm: number; // maior Epley da sessão (1RM estimado, cru — front arredonda)
  volume: number; // Σ peso*reps da sessão
}

export interface PR {
  peso: number;
  reps: number;
  data: string; // ISO da sessão do recorde
}

// 1RM estimado de Epley.
export function epley(peso: number, reps: number): number {
  return peso * (1 + reps / 30);
}

// Um ponto por sessão, ordenado por data ascendente.
export function agregarPorSessao(series: SerieEvolucao[]): PontoEvolucao[] {
  const porSessao = new Map<string, SerieEvolucao[]>();
  for (const s of series) {
    const lista = porSessao.get(s.sessaoId) ?? [];
    lista.push(s);
    porSessao.set(s.sessaoId, lista);
  }
  const pontos: PontoEvolucao[] = [];
  for (const [sessaoId, lista] of porSessao) {
    // Todas as séries da mesma sessão compartilham a data (concluida_em da
    // sessão), então qualquer uma serve.
    pontos.push({
      sessaoId,
      data: lista[0]!.data,
      cargaMax: Math.max(...lista.map((s) => s.peso)),
      um_rm: Math.max(...lista.map((s) => epley(s.peso, s.reps))),
      volume: lista.reduce((acc, s) => acc + s.peso * s.reps, 0),
    });
  }
  pontos.sort((a, b) => a.data.localeCompare(b.data));
  return pontos;
}

// Recorde de carga: maior peso; em empate, mais reps; depois a primeira.
export function calcularPR(series: SerieEvolucao[]): PR | null {
  let melhor: SerieEvolucao | null = null;
  for (const s of series) {
    if (
      melhor === null ||
      s.peso > melhor.peso ||
      (s.peso === melhor.peso && s.reps > melhor.reps)
    ) {
      melhor = s;
    }
  }
  return melhor ? { peso: melhor.peso, reps: melhor.reps, data: melhor.data } : null;
}

// Contrato da rota GET /exercicios/:id/evolucao.
export type PeriodoEvolucao = "1m" | "3m" | "tudo";
export interface EvolucaoResponse {
  pr: PR | null;
  pontos: PontoEvolucao[];
}
