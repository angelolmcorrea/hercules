// Montagem das séries de uma sessão a partir da ficha. Função PURA, compartilhada
// entre o backend (online, ao iniciar/registrar treino) e o cliente (offline).
// Mantém UMA regra de "quantas séries e com que carga", evitando divergência.

export interface MontarExercicio {
  id: string; // rotina_exercicio_id
  exercicioId: string;
  exercicio: { nome: string };
  posicao: number;
  seriesAlvo: number | null;
  repsAlvo: string | null;
  pesoAlvo: number | null;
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
    const n = re.seriesAlvo && re.seriesAlvo > 0 ? re.seriesAlvo : 3;
    const pesos = cargas[re.exercicioId] ?? [];
    for (let i = 0; i < n; i++) {
      series.push({
        id: novoId(),
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        exercicioNome: re.exercicio.nome,
        posicaoEx: re.posicao,
        numSerie: i + 1,
        repsAlvo: re.repsAlvo ?? "",
        peso: pesos[i] ?? re.pesoAlvo ?? null,
      });
    }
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
