import { LocalNotifications } from "@capacitor/local-notifications";
import { idParaNumero } from "./id-numerico.ts";
import { useNotificacao } from "./useNotificacao.ts";

let permissaoPedida = false;

// Chamar uma vez, cedo (no boot do app nativo). O proprio iOS mostra o dialogo
// do sistema; nao precisa de gesto do usuario como o Web Push exige.
export async function pedirPermissaoNotificacao(): Promise<void> {
  if (permissaoPedida) return;
  permissaoPedida = true;
  try {
    const status = await LocalNotifications.requestPermissions();
    // "granted" é o único estado em que a notificação de fato chega; qualquer
    // outro (em especial "denied", que é o caso real no iOS após um dialogo
    // respondido) precisa acender o banner, senao o agendamento segue
    // "funcionando" silenciosamente sem nunca disparar.
    useNotificacao.getState().marcarNegada(status.display !== "granted");
  } catch (e) {
    // Se a chamada em si falhar, não dá pra saber o estado real da permissão —
    // desfaz o latch pra um boot seguinte poder tentar de novo, em vez de ficar
    // marcado como "já pedida" pra sempre.
    permissaoPedida = false;
    throw e;
  }
}

export async function agendarDescansoNativo(id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [{
      id: idParaNumero(id),
      title: titulo,
      body: corpo,
      schedule: { at: new Date(Date.now() + atrasoSeg * 1000) },
      // No iOS, sem "sound" a notificacao chega muda (nao ha som padrao implicito
      // como no Android). O plugin nao expoe o som padrao real da Apple; qualquer
      // nome que nao seja um arquivo empacotado (caso de "default") cai no fallback
      // do iOS pro som padrao do sistema.
      sound: "default",
    }],
  });
}

export async function cancelarDescansoNativo(id: string): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: idParaNumero(id) }] });
}
