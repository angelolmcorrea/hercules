import type { Treino, TreinoComFichas, TreinoInput } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

const url = (id: string): string => `/api/v1/treinos/${encodeURIComponent(id)}`;
// Mudar treino não entra em fila: sem internet, avisa na hora em vez de deixar o botão parado.
// navigator.onLine pode dizer "conectado" sem estar; aí o fetch falha com TypeError.
export async function comInternet<T>(fn: () => Promise<T>): Promise<T> {
  const semInternet = new Error("Sem internet. Conecte-se para mudar seus treinos.");
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw semInternet;
  try {
    return await fn();
  } catch (e) {
    throw e instanceof TypeError ? semInternet : e;
  }
}

export const listarTreinos = (): Promise<TreinoComFichas[]> => apiFetch("/api/v1/treinos");
export const criarTreino = (body: TreinoInput): Promise<Treino> => comInternet(() => apiFetch("/api/v1/treinos", { method: "POST", body }));
export const renomearTreino = (id: string, nome: string): Promise<Treino> => comInternet(() => apiFetch(url(id), { method: "PATCH", body: { nome } }));
export const ativarTreino = (id: string): Promise<Treino> => comInternet(() => apiFetch(`${url(id)}/ativar`, { method: "POST" }));
export const apagarTreino = (id: string): Promise<void> => comInternet(() => apiFetch(url(id), { method: "DELETE" }));
