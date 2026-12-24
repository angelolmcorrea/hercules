import { create } from "zustand";
import type { MetodoConta, Plano } from "@hercules/shared";
import { checarAuth } from "./auth.api.ts";
import { resolverAuth, salvarAuth, carregarAuth, limparAuth } from "./auth-offline.ts";
import { garantirDono } from "./dados-locais.ts";

interface AuthState {
  usuario: string | null;
  admin: boolean;
  metodo: MetodoConta;
  email: string | null;
  boasVindas: boolean;
  plano: Plano | null;
  playContaId: string | null;
  carregando: boolean;
  carregar: () => Promise<void>;
  definirPlano: (p: Plano) => void;
  limpar: () => void;
}

const DESLOGADO = { usuario: null, admin: false, metodo: "usuario" as MetodoConta, email: null, boasVindas: false, plano: null, playContaId: null };

export const useAuth = create<AuthState>((set) => ({
  ...DESLOGADO,
  carregando: true,
  carregar: async () => {
    const r = await checarAuth();
    if (r.tipo === "ok" && (await garantirDono(r.conta.id))) {
      // Outra pessoa entrou: recomeça, porque os dados da anterior já estavam em memória.
      location.reload();
      return;
    }
    const estado = resolverAuth(r, carregarAuth());
    if (estado) salvarAuth(estado);
    else limparAuth();
    set({ ...(estado ?? DESLOGADO), carregando: false });
  },
  definirPlano: (plano) => {
    const salvo = carregarAuth();
    if (salvo) salvarAuth({ ...salvo, plano });
    set({ plano });
  },
  limpar: () => { limparAuth(); set(DESLOGADO); },
}));
