import type { ConcluirCorridaInput, Corrida, CorridaDetalhe } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const iniciarCorrida = (id: string): Promise<CorridaDetalhe> =>
  apiFetch("/api/v1/corridas", { method: "POST", body: { id } });

export const criarCorridaManual = (id: string, distanciaM: number, duracaoSeg: number, data: string): Promise<Corrida> =>
  apiFetch("/api/v1/corridas/manual", { method: "POST", body: { id, distanciaM, duracaoSeg, data } });

export const buscarCorrida = (id: string): Promise<CorridaDetalhe> =>
  apiFetch(`/api/v1/corridas/${encodeURIComponent(id)}`);

export const concluirCorrida = (id: string, body: ConcluirCorridaInput): Promise<Corrida> =>
  apiFetch(`/api/v1/corridas/${encodeURIComponent(id)}/concluir`, { method: "POST", body });

export const listarCorridas = (): Promise<Corrida[]> => apiFetch("/api/v1/corridas");

export const removerCorrida = (id: string): Promise<void> =>
  apiFetch(`/api/v1/corridas/${encodeURIComponent(id)}`, { method: "DELETE" });

export const buscarCorridaAtiva = async (): Promise<CorridaDetalhe | null> => {
  const r = await apiFetch<CorridaDetalhe | undefined>("/api/v1/corrida-ativa");
  return r ?? null;
};
