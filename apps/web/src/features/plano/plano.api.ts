import type { Plano } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const enviarCompra = (token: string): Promise<Plano> => apiFetch("/api/v1/assinatura", { method: "POST", body: { token } });
export const escolherFichaLivre = (rotinaId: string): Promise<Plano> => apiFetch("/api/v1/assinatura/ficha-livre", { method: "POST", body: { rotinaId } });
