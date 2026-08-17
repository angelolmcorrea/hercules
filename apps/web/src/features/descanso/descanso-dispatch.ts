import { Capacitor } from "@capacitor/core";
import { agendarDescanso as agendarDescansoWeb, cancelarDescanso as cancelarDescansoWeb } from "./descanso.api.ts";
import { agendarDescansoNativo, cancelarDescansoNativo } from "./notificacoes-nativas.ts";

// Mesmas assinaturas de descanso.api.ts — SessaoPage.tsx nao precisa saber
// qual implementacao esta rodando, so troca de onde importa.
export const agendarDescanso = (id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> =>
  Capacitor.isNativePlatform()
    ? agendarDescansoNativo(id, atrasoSeg, titulo, corpo)
    : agendarDescansoWeb(id, atrasoSeg, titulo, corpo);

export const cancelarDescanso = (id: string): Promise<void> =>
  Capacitor.isNativePlatform() ? cancelarDescansoNativo(id) : cancelarDescansoWeb(id);
