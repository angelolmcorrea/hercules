import { apiFetch } from "../../services/api.ts";

export const agendarDescanso = (id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> =>
  apiFetch("/api/v1/rest/schedule", { method: "POST", body: { id, atrasoSeg, titulo, corpo } });

export const cancelarDescanso = (id: string): Promise<void> =>
  apiFetch(`/api/v1/rest/${encodeURIComponent(id)}`, { method: "DELETE" });
