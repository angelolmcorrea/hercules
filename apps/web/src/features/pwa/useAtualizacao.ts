import { create } from "zustand";

interface AtualizacaoState {
  precisa: boolean;
  aplicar: () => void;
  // Chamado pelo registerSW (main) quando há uma versão nova esperando.
  marcar: (aplicar: () => void) => void;
}

// Sinaliza que existe uma versão nova do app em "waiting". O banner lê `precisa` e
// chama `aplicar` (ativa o SW novo + recarrega).
export const useAtualizacao = create<AtualizacaoState>((set) => ({
  precisa: false,
  aplicar: () => {},
  marcar: (aplicar) => set({ precisa: true, aplicar }),
}));
