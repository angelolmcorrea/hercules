import type { ResumoTreino, SessaoExecucao, SessaoConcluida, SincronizarSessaoInput } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const iniciarSessao = (id: string, rotinaId: string): Promise<SessaoExecucao> =>
  apiFetch("/api/v1/sessoes", { method: "POST", body: { id, rotinaId } });
export const buscarSessao = (id: string): Promise<SessaoExecucao> => apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`);
export const registrarSerie = (
  serieId: string,
  patch: { peso?: number | null; reps?: number | null; rpe?: number | null; aquecimento?: boolean; concluida?: boolean },
): Promise<void> => apiFetch(`/api/v1/series/${encodeURIComponent(serieId)}`, { method: "PATCH", body: patch });
export const concluirSessao = (id: string): Promise<ResumoTreino> => apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}/concluir`, { method: "POST" });
export const descartarSessao = (id: string): Promise<void> => apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "DELETE" });
export const listarSessoesConcluidas = (): Promise<SessaoConcluida[]> => apiFetch("/api/v1/sessoes");
export const criarTreinoHistorico = (id: string, rotinaId: string, data: string): Promise<SessaoExecucao> =>
  apiFetch("/api/v1/sessoes/historico", { method: "POST", body: { id, rotinaId, data } });
export const removerTreinoHistorico = (id: string): Promise<void> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}/historico`, { method: "DELETE" });
export const buscarSessaoAtiva = async (): Promise<SessaoExecucao | null> => {
  const r = await apiFetch<SessaoExecucao | undefined>("/api/v1/sessao-ativa");
  return r ?? null;
};
export const sincronizarSessao = (id: string, input: SincronizarSessaoInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "PUT", body: input });
export const buscarCargasRecentes = (): Promise<Record<string, number[]>> =>
  apiFetch("/api/v1/cargas-recentes");
