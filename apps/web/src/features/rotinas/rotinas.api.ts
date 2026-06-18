import type { Rotina, RotinaDetalhe, RotinaExercicioInput, RotinaInput } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const listarRotinas = (): Promise<Rotina[]> => apiFetch("/api/v1/rotinas");
export const buscarRotina = (id: string): Promise<RotinaDetalhe> => apiFetch(`/api/v1/rotinas/${encodeURIComponent(id)}`);
export const criarRotina = (body: RotinaInput): Promise<Rotina> => apiFetch("/api/v1/rotinas", { method: "POST", body });
export const renomearRotina = (id: string, nome: string): Promise<Rotina> => apiFetch(`/api/v1/rotinas/${encodeURIComponent(id)}`, { method: "PATCH", body: { nome } });
export const atualizarRotina = (id: string, body: { nome?: string; diasSemana?: number[] }): Promise<Rotina> =>
  apiFetch(`/api/v1/rotinas/${encodeURIComponent(id)}`, { method: "PATCH", body });
export const excluirRotina = (id: string): Promise<void> => apiFetch(`/api/v1/rotinas/${encodeURIComponent(id)}`, { method: "DELETE" });

export const adicionarExercicio = (rotinaId: string, body: RotinaExercicioInput): Promise<void> =>
  apiFetch(`/api/v1/rotinas/${encodeURIComponent(rotinaId)}/exercicios`, { method: "POST", body });
export const atualizarVinculo = (
  id: string,
  body: { posicao?: number; descansoSeg?: number | null; series?: { repsAlvo: string | null; pesoAlvo: number | null }[] },
): Promise<void> => apiFetch(`/api/v1/rotina-exercicios/${encodeURIComponent(id)}`, { method: "PATCH", body });
export const removerVinculo = (id: string): Promise<void> =>
  apiFetch(`/api/v1/rotina-exercicios/${encodeURIComponent(id)}`, { method: "DELETE" });

export const reordenarRotina = (rotinaId: string, ordem: string[]): Promise<void> =>
  apiFetch(`/api/v1/rotinas/${encodeURIComponent(rotinaId)}/ordem`, { method: "PATCH", body: { ordem } });
