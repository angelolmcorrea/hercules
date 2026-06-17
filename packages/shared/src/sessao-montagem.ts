// Montagem das séries de uma sessão a partir da ficha. Função PURA, compartilhada
// entre o backend (online, ao iniciar/registrar treino) e o cliente (offline).
// Mantém UMA regra de "quantas séries e com que carga", evitando divergência.

import type { SerieAlvo } from "./index.js";

export interface MontarExercicio {
  id: string; // rotina_exercicio_id
  exercicioId: string;
  exercicio: { nome: string };
  posicao: number;
  series: SerieAlvo[];
}

export interface SerieMontada {
  id: string;
  rotinaExercicioId: string;
  exercicioId: string;
  exercicioNome: string;
  posicaoEx: number;
  numSerie: number;
  repsAlvo: string;
  peso: number | null;
}

/**
 * @param exercicios exercícios da ficha (ordem já definida por `posicao`).
 * @param cargas exercicioId -> última carga por série (sem aquecimento).
 * @param novoId gerador de id (randomUUID no back, ulid no front).
 */
export function montarSeriesDaFicha(
  exercicios: MontarExercicio[],
  cargas: Record<string, number[]>,
  novoId: () => string,
): SerieMontada[] {
  const series: SerieMontada[] = [];
  for (const re of exercicios) {
    const pesos = cargas[re.exercicioId] ?? [];
    re.series.forEach((s, i) => {
      series.push({
        id: novoId(),
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        exercicioNome: re.exercicio.nome,
        posicaoEx: re.posicao,
        numSerie: s.numSerie,
        repsAlvo: s.repsAlvo ?? "",
        peso: pesos[i] ?? s.pesoAlvo ?? null, // última vez > prescrição
      });
    });
  }
  return series;
}

// DTO do PUT /sessoes/:id (sincronização da criação offline).
export interface SincronizarSessaoInput {
  rotinaId: string;
  rotinaNome: string;
  series: SerieMontada[];
}

// Série adicionada durante a execução (botão "Adicionar série").
// posicao_ex e num_serie são derivados no backend a partir das séries irmãs.
export interface NovaSerieInput {
  serieId: string;
  rotinaExercicioId: string;
  exercicioId: string;
  exercicioNome: string;
  repsAlvo: string;
  peso: number | null;
}
