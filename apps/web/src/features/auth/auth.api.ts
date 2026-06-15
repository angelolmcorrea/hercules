import type { UsuarioAtual } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export const login = (usuario: string, senha: string): Promise<void> =>
  apiFetch("/api/v1/login", { method: "POST", body: { usuario, senha } });

export const logout = (): Promise<void> => apiFetch("/api/v1/logout", { method: "POST" });

export const trocarSenha = (senhaAtual: string, senhaNova: string): Promise<void> =>
  apiFetch("/api/v1/conta/senha", { method: "POST", body: { senhaAtual, senhaNova } });

export const checarAuth = async (): Promise<Pick<UsuarioAtual, "usuario" | "admin"> | null> => {
  try {
    return await apiFetch("/api/v1/auth/check");
  } catch {
    return null;
  }
};
