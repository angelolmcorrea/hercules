import { create } from "zustand";

interface NotificacaoState {
  negada: boolean;
  alarmeAproximado: boolean;
  marcarNegada: (negada: boolean) => void;
  marcarAlarmeAproximado: (aproximado: boolean) => void;
}

// negada: sem permissão, os avisos são agendados sem erro e nunca chegam.
// alarmeAproximado: só Android; o aviso chega, mas o sistema pode atrasá-lo.
export const useNotificacao = create<NotificacaoState>((set) => ({
  negada: false,
  alarmeAproximado: false,
  marcarNegada: (negada) => set({ negada }),
  marcarAlarmeAproximado: (alarmeAproximado) => set({ alarmeAproximado }),
}));
