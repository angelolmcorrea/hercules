import type { RotinaDetalhe, SessaoExecucao, ExercicioSessao, SerieRegistrada } from "@hercules/shared";
import { montarSeriesDaFicha, type SerieMontada } from "@hercules/shared";
import { novoId } from "../../lib/id.ts";
import { enfileirarCriacao } from "./fila-salvamento.ts";

const CHAVE = "hercules.sessao-local";
const DESCANSO_PADRAO_SEG = 90; // espelha o backend (db/sessoes.ts)

interface SessaoLocalPersistida {
  sessao: SessaoExecucao;
  sincronizada: boolean;
}

export function salvarLocal(sessao: SessaoExecucao, sincronizada: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ sessao, sincronizada } satisfies SessaoLocalPersistida));
  } catch {
    /* quota/privado: ignora */
  }
}

export function carregarLocal(): SessaoLocalPersistida | null {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE) : null;
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SessaoLocalPersistida>;
    return p.sessao ? { sessao: p.sessao as SessaoExecucao, sincronizada: p.sincronizada ?? false } : null;
  } catch {
    return null;
  }
}

export function marcarSincronizada(): void {
  const atual = carregarLocal();
  if (atual) salvarLocal(atual.sessao, true);
}

export function limparLocal(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(CHAVE);
}

function toSerieRegistrada(s: SerieMontada): SerieRegistrada {
  return { id: s.id, numSerie: s.numSerie, repsAlvo: s.repsAlvo, reps: null, peso: s.peso, rpe: null, aquecimento: false, concluida: false };
}

// PURA: monta a SessaoExecucao local a partir da ficha + séries já montadas.
// Espelha o `montarSessao` do backend (agrupa por rotina_exercicio_id, ultimaVez = cargas).
export function montarSessaoLocal(
  id: string,
  rotina: RotinaDetalhe,
  series: SerieMontada[],
  cargas: Record<string, number[]>,
): SessaoExecucao {
  const exercicios: ExercicioSessao[] = rotina.exercicios.map((re) => ({
    rotinaExercicioId: re.id,
    exercicioId: re.exercicioId,
    descansoSeg: re.descansoSeg ?? re.exercicio.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
    exercicio: re.exercicio,
    series: series.filter((s) => s.rotinaExercicioId === re.id).map(toSerieRegistrada),
    ultimaVez: cargas[re.exercicioId] ?? [],
  }));
  return {
    id,
    rotinaId: rotina.id,
    rotinaNome: rotina.nome,
    status: "em_andamento",
    iniciadaEm: new Date().toISOString(),
    exercicios,
  };
}

// Cria a sessão localmente, persiste como ativa (não sincronizada) e enfileira a criação.
export function iniciarSessaoOffline(rotina: RotinaDetalhe, cargas: Record<string, number[]>): SessaoExecucao {
  const id = novoId();
  const series = montarSeriesDaFicha(
    rotina.exercicios.map((re) => ({
      id: re.id,
      exercicioId: re.exercicioId,
      exercicio: { nome: re.exercicio.nome },
      posicao: re.posicao,
      seriesAlvo: re.seriesAlvo,
      repsAlvo: re.repsAlvo,
      pesoAlvo: re.pesoAlvo,
    })),
    cargas,
    novoId,
  );
  const sessao = montarSessaoLocal(id, rotina, series, cargas);
  salvarLocal(sessao, false);
  enfileirarCriacao(id, { rotinaId: rotina.id, rotinaNome: rotina.nome, series });
  return sessao;
}
