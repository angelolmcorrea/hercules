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

// Dados do último treino por série de um exercício (peso + reps).
export interface UltimaVezItem {
  peso: number | null;
  reps: number | null;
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
  reps: number | null;
}

/**
 * @param exercicios exercícios da ficha (ordem já definida por `posicao`).
 * @param cargas exercicioId -> última vez por série (peso + reps, sem aquecimento).
 * @param novoId gerador de id (randomUUID no back, ulid no front).
 */
export function montarSeriesDaFicha(
  exercicios: MontarExercicio[],
  cargas: Record<string, UltimaVezItem[]>,
  novoId: () => string,
): SerieMontada[] {
  const series: SerieMontada[] = [];
  for (const re of exercicios) {
    const itens = cargas[re.exercicioId] ?? [];
    re.series.forEach((s, i) => {
      const ultima = itens[i];
      series.push({
        id: novoId(),
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        exercicioNome: re.exercicio.nome,
        posicaoEx: re.posicao,
        numSerie: s.numSerie,
        repsAlvo: s.repsAlvo ?? "",
        peso: ultima?.peso ?? s.pesoAlvo ?? null, // última vez > prescrição
        reps: ultima?.reps ?? null,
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

// Exercício adicionado com a ficha em andamento (botão "Adicionar exercício").
// O cliente gera o rotinaExercicioId (idempotência em retry). O backend cria o
// vínculo na ficha (persiste pras próximas execuções) e semeia as séries na sessão;
// posição/nome/séries padrão (3×12) são derivados no backend.
export interface NovoExercicioSessaoInput {
  rotinaExercicioId: string;
  exercicioId: string;
}
