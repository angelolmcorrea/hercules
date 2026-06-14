import type { Perfil, PerfilInput } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const buscarPerfil = (): Promise<Perfil> => apiFetch("/api/v1/perfil");
export const salvarPerfil = (body: PerfilInput): Promise<Perfil> =>
  apiFetch("/api/v1/perfil", { method: "PUT", body });
