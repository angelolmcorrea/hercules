import { apiFetch } from "../../services/api.ts";

export const checarAuth = async (): Promise<true> => {
  await apiFetch("/api/v1/auth/check");
  return true;
};

export const login = (senha: string): Promise<void> =>
  apiFetch("/api/v1/login", { method: "POST", body: { senha } });
