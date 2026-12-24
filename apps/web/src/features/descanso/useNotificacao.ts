import { create } from "zustand";

interface NotificacaoState {
  negada: boolean;
  marcarNegada: (negada: boolean) => void;
}

// Sinaliza que a permissão de notificação local do iOS foi negada. Sem isso o app
// agenda os avisos de descanso normalmente (a chamada nem dá erro) e eles nunca
// chegam — o banner lê `negada` pra dar o único sinal que existe desse estado.
export const useNotificacao = create<NotificacaoState>((set) => ({
  negada: false,
  marcarNegada: (negada) => set({ negada }),
}));
