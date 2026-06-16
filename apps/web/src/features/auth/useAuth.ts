import { create } from "zustand";
import { checarAuth } from "./auth.api.ts";
import { resolverAuth, salvarAuth, carregarAuth, limparAuth, limparCacheApi } from "./auth-offline.ts";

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
    const estado = resolverAuth(await checarAuth(), carregarAuth());
    if (estado) salvarAuth(estado);
    else limparAuth();
    set({ usuario: estado?.usuario ?? null, admin: estado?.admin ?? false, carregando: false });
  },
  setLogado: (usuario, admin) => { salvarAuth({ usuario, admin }); void limparCacheApi(); set({ usuario, admin }); },
  limpar: () => { limparAuth(); set({ usuario: null, admin: false }); },
}));
