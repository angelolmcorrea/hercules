import type { RotinaDetalhe, SessaoExecucao, ExercicioSessao, SerieRegistrada } from "@hercules/shared";
import { montarSeriesDaFicha, type SerieMontada, type UltimaVezItem } from "@hercules/shared";
import { novoId } from "../../lib/id.ts";
import { enfileirarCriacao, type SeriePatch } from "./fila-salvamento.ts";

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

// PURA: aplica um patch de série na árvore da sessão (imutável). Usada pra refletir a
// edição no cache canônico — sem isso a UI remontava com o valor antigo (e o blur em
// branco reescrevia null por cima do que já estava salvo).
export function aplicarPatchSerie(sessao: SessaoExecucao, serieId: string, patch: SeriePatch): SessaoExecucao {
  return {
    ...sessao,
    exercicios: sessao.exercicios.map((ex) => ({
      ...ex,
      series: ex.series.map((s) => (s.id === serieId ? { ...s, ...patch } : s)),
    })),
  };
}

// PURA: acrescenta uma série ao exercício (por rotinaExercicioId) da sessão (imutável).
export function adicionarSerieNaSessao(
  sessao: SessaoExecucao,
  rotinaExercicioId: string,
  serie: SerieRegistrada,
): SessaoExecucao {
  return {
    ...sessao,
    exercicios: sessao.exercicios.map((ex) =>
      ex.rotinaExercicioId === rotinaExercicioId ? { ...ex, series: [...ex.series, serie] } : ex,
    ),
  };
}

// PURA: remove uma série do exercício (por rotinaExercicioId) e renumera as restantes (imutável).
export function removerSerieDaSessao(
  sessao: SessaoExecucao,
  rotinaExercicioId: string,
  serieId: string,
): SessaoExecucao {
  return {
    ...sessao,
    exercicios: sessao.exercicios.map((ex) => {
      if (ex.rotinaExercicioId !== rotinaExercicioId) return ex;
      const series = ex.series
        .filter((s) => s.id !== serieId)
        .map((s, i) => ({ ...s, numSerie: i + 1 }));
      return { ...ex, series };
    }),
  };
}

// Reflete a remoção na sessão local persistida (offline, não-sincronizada).
export function removerSerieLocal(sessaoId: string, rotinaExercicioId: string, serieId: string): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(removerSerieDaSessao(local.sessao, rotinaExercicioId, serieId), false);
  }
}

// PURA: reordena os exercícios da sessão segundo `ordem` (rotinaExercicioId), imutável.
// Defensiva: se `ordem` não cobre exatamente todos os exercícios (algum sem
// rotinaExercicioId ou faltando na lista), devolve a sessão inalterada — evita uma
// reordenação parcial/não-determinística.
export function reordenarExerciciosNaSessao(sessao: SessaoExecucao, ordem: string[]): SessaoExecucao {
  const pos = new Map(ordem.map((id, i) => [id, i]));
  if (sessao.exercicios.some((e) => e.rotinaExercicioId == null || !pos.has(e.rotinaExercicioId))) {
    return sessao;
  }
  const exercicios = [...sessao.exercicios].sort(
    (a, b) => pos.get(a.rotinaExercicioId!)! - pos.get(b.rotinaExercicioId!)!,
  );
  return { ...sessao, exercicios };
}

// Reflete a reordenação na sessão local persistida (offline, não-sincronizada).
export function reordenarExerciciosLocal(sessaoId: string, ordem: string[]): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(reordenarExerciciosNaSessao(local.sessao, ordem), false);
  }
}

// Reflete a nova série na sessão local persistida (offline, não-sincronizada).
export function adicionarSerieLocal(sessaoId: string, rotinaExercicioId: string, serie: SerieRegistrada): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(adicionarSerieNaSessao(local.sessao, rotinaExercicioId, serie), false);
  }
}

// Reflete a edição na sessão local persistida (offline, não-sincronizada), pra
// sobreviver a reload antes do sync.
export function aplicarPatchSerieLocal(sessaoId: string, serieId: string, patch: SeriePatch): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(aplicarPatchSerie(local.sessao, serieId, patch), false);
  }
}

function toSerieRegistrada(s: SerieMontada): SerieRegistrada {
  return { id: s.id, numSerie: s.numSerie, repsAlvo: s.repsAlvo, reps: s.reps, peso: s.peso, rpe: null, aquecimento: false, concluida: false };
}

// PURA: monta a SessaoExecucao local a partir da ficha + séries já montadas.
// Espelha o `montarSessao` do backend (agrupa por rotina_exercicio_id, ultimaVez = cargas).
export function montarSessaoLocal(
  id: string,
  rotina: RotinaDetalhe,
  series: SerieMontada[],
  cargas: Record<string, UltimaVezItem[]>,
): SessaoExecucao {
  const exercicios: ExercicioSessao[] = rotina.exercicios.map((re) => ({
    rotinaExercicioId: re.id,
    exercicioId: re.exercicioId,
    descansoSeg: re.descansoSeg ?? re.exercicio.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
    exercicio: re.exercicio,
    series: series.filter((s) => s.rotinaExercicioId === re.id).map(toSerieRegistrada),
    ultimaVez: (cargas[re.exercicioId] ?? []).map((u) => u.peso).filter((p): p is number => p !== null),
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
export function iniciarSessaoOffline(rotina: RotinaDetalhe, cargas: Record<string, UltimaVezItem[]>): SessaoExecucao {
  const id = novoId();
  const series = montarSeriesDaFicha(
    rotina.exercicios.map((re) => ({
      id: re.id,
      exercicioId: re.exercicioId,
      exercicio: { nome: re.exercicio.nome },
      posicao: re.posicao,
      series: re.series,
    })),
    cargas,
    novoId,
  );
  const sessao = montarSessaoLocal(id, rotina, series, cargas);
  salvarLocal(sessao, false);
  enfileirarCriacao(id, { rotinaId: rotina.id, rotinaNome: rotina.nome, series });
  return sessao;
}
