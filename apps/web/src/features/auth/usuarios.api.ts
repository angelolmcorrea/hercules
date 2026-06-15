import type { Usuario } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";
export const listarUsuarios = (): Promise<Usuario[]> => apiFetch("/api/v1/usuarios");
export const criarUsuario = (usuario: string, senha: string, admin: boolean): Promise<Usuario> =>
  apiFetch("/api/v1/usuarios", { method: "POST", body: { usuario, senha, admin } });
export const excluirUsuario = (id: string): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}`, { method: "DELETE" });
export const resetarSenha = (id: string, senhaNova: string): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}/senha`, { method: "POST", body: { senhaNova } });
export const definirAdmin = (id: string, admin: boolean): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}`, { method: "PATCH", body: { admin } });
