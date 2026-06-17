import type { EvolucaoResponse, PeriodoEvolucao } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export function buscarEvolucao(exercicioId: string, periodo: PeriodoEvolucao): Promise<EvolucaoResponse> {
  return apiFetch<EvolucaoResponse>(
    `/api/v1/exercicios/${encodeURIComponent(exercicioId)}/evolucao?periodo=${periodo}`,
  );
}
