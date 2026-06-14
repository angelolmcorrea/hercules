import type { Exercicio } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export function listarExercicios(q?: string): Promise<Exercicio[]> {
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiFetch<Exercicio[]>(`/api/v1/exercicios${qs}`);
}

export function buscarExercicio(id: string): Promise<Exercicio> {
  return apiFetch<Exercicio>(`/api/v1/exercicios/${encodeURIComponent(id)}`);
}
