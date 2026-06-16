import type { ResultadoAuth } from "./auth-offline.ts";
import { apiFetch, ApiError } from "../../services/api.ts";

export const login = (usuario: string, senha: string): Promise<void> =>
  apiFetch("/api/v1/login", { method: "POST", body: { usuario, senha } });

export const logout = (): Promise<void> => apiFetch("/api/v1/logout", { method: "POST" });

export const trocarSenha = (senhaAtual: string, senhaNova: string): Promise<void> =>
  apiFetch("/api/v1/conta/senha", { method: "POST", body: { senhaAtual, senhaNova } });

// Distingue sessão inválida (401 -> deslogar) de falta de rede (offline -> manter sessão local).
export const checarAuth = async (): Promise<ResultadoAuth> => {
  try {
    const r = await apiFetch<{ usuario: string; admin: boolean }>("/api/v1/auth/check");
    return { tipo: "ok", usuario: r.usuario, admin: r.admin };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { tipo: "deslogar" };
    return { tipo: "offline" };
  }
};
