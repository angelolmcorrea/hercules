import { create } from "zustand";
import { checarAuth } from "./auth.api.ts";

interface AuthState {
  usuario: string | null;
  admin: boolean;
  carregando: boolean;
  carregar: () => Promise<void>;
  setLogado: (usuario: string, admin: boolean) => void;
  limpar: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  usuario: null,
  admin: false,
  carregando: true,
  carregar: async () => {
    const r = await checarAuth();
    set({ usuario: r?.usuario ?? null, admin: r?.admin ?? false, carregando: false });
  },
  setLogado: (usuario, admin) => set({ usuario, admin }),
  limpar: () => set({ usuario: null, admin: false }),
}));
