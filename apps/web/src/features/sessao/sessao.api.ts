import type { ResumoTreino, SessaoExecucao, SessaoConcluida, SincronizarSessaoInput, NovaSerieInput, NovoExercicioSessaoInput, UltimaVezItem } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";
import { carregarLocal, limparLocal } from "./sessao-local.ts";
import { limparCriacao } from "./fila-salvamento.ts";

export const iniciarSessao = (id: string, rotinaId: string): Promise<SessaoExecucao> =>
  apiFetch("/api/v1/sessoes", { method: "POST", body: { id, rotinaId } });

export const buscarSessao = async (id: string): Promise<SessaoExecucao> => {
  const local = carregarLocal();
  if (local && local.sessao.id === id && !local.sincronizada) return local.sessao;
  return apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`);
};

export const registrarSerie = (
  serieId: string,
  patch: { peso?: number | null; reps?: number | null; rpe?: number | null; aquecimento?: boolean; concluida?: boolean },
): Promise<void> => apiFetch(`/api/v1/series/${encodeURIComponent(serieId)}`, { method: "PATCH", body: patch });
export const concluirSessao = (id: string): Promise<ResumoTreino> => apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}/concluir`, { method: "POST" });

export const descartarSessao = async (id: string): Promise<void> => {
  const local = carregarLocal();
  if (local && local.sessao.id === id && !local.sincronizada) {
    limparLocal();
    limparCriacao();
    return; // sessão só existe localmente; nada a apagar no servidor
  }
  return apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "DELETE" });
};

export const listarSessoesConcluidas = (): Promise<SessaoConcluida[]> => apiFetch("/api/v1/sessoes");
export const criarTreinoHistorico = (id: string, rotinaId: string, data: string): Promise<SessaoExecucao> =>
  apiFetch("/api/v1/sessoes/historico", { method: "POST", body: { id, rotinaId, data } });
export const removerTreinoHistorico = (id: string): Promise<void> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}/historico`, { method: "DELETE" });

export const buscarSessaoAtiva = async (): Promise<SessaoExecucao | null> => {
  const local = carregarLocal();
  if (local && !local.sincronizada) return local.sessao;
  try {
    const r = await apiFetch<SessaoExecucao | undefined>("/api/v1/sessao-ativa");
    return r ?? null;
  } catch {
    return null; // offline e sem sessão local
  }
};
export const sincronizarSessao = (id: string, input: SincronizarSessaoInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "PUT", body: input });
export const buscarCargasRecentes = (): Promise<Record<string, UltimaVezItem[]>> =>
  apiFetch("/api/v1/cargas-recentes");
export const adicionarSerie = (sessaoId: string, input: NovaSerieInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(sessaoId)}/series`, { method: "POST", body: input });

// Adiciona um exercício inteiro com a sessão em andamento (só online: o catálogo exige rede).
export const adicionarExercicioSessao = (sessaoId: string, input: NovoExercicioSessaoInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(sessaoId)}/exercicios`, { method: "POST", body: input });

export const removerSerie = (sessaoId: string, serieId: string): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(sessaoId)}/series/${encodeURIComponent(serieId)}`, { method: "DELETE" });

export const reordenarSessao = (id: string, ordem: string[]): Promise<SessaoExecucao> =>
  apiFetch<SessaoExecucao>(`/api/v1/sessoes/${encodeURIComponent(id)}/ordem`, { method: "PATCH", body: { ordem } });
