import { Capacitor } from "@capacitor/core";
import type { ResultadoAuth } from "./auth-offline.ts";
import { apiFetch, ApiError } from "../../services/api.ts";
import { limparTokenNativo, salvarTokenNativo } from "../../services/token-nativo.ts";

export const login = async (usuario: string, senha: string): Promise<void> => {
  const { token } = await apiFetch<{ token: string }>("/api/v1/login", { method: "POST", body: { usuario, senha } });
  // Só guarda o token no app nativo (sem cookie confiável em origem cruzada, usa
  // Bearer). Na web o cookie HttpOnly da resposta já basta — guardar o token em
  // localStorage ali exporia a sessão a qualquer XSS, o que o HttpOnly existe pra evitar.
  if (Capacitor.isNativePlatform() && token) salvarTokenNativo(token);
};

export const logout = async (): Promise<void> => {
  await apiFetch("/api/v1/logout", { method: "POST" });
  if (Capacitor.isNativePlatform()) limparTokenNativo();
};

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
