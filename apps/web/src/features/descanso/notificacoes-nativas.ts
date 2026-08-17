import { LocalNotifications } from "@capacitor/local-notifications";
import { idParaNumero } from "./id-numerico.ts";

let permissaoPedida = false;

// Chamar uma vez, cedo (no boot do app nativo). O proprio iOS mostra o dialogo
// do sistema; nao precisa de gesto do usuario como o Web Push exige.
export async function pedirPermissaoNotificacao(): Promise<void> {
  if (permissaoPedida) return;
  permissaoPedida = true;
  await LocalNotifications.requestPermissions();
}

export async function agendarDescansoNativo(id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [{
      id: idParaNumero(id),
      title: titulo,
      body: corpo,
      schedule: { at: new Date(Date.now() + atrasoSeg * 1000) },
    }],
  });
}

export async function cancelarDescansoNativo(id: string): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: idParaNumero(id) }] });
}
