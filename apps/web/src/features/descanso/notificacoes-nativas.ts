import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { idParaNumero } from "./id-numerico.ts";
import { useNotificacao } from "./useNotificacao.ts";

let permissaoPedida = false;
let listenerVisibilidadeRegistrado = false;

// O iOS não mata o processo (nem a heap JS) quando o app só vai pro segundo
// plano — abrir os Ajustes do sistema e voltar é exatamente esse caso. Sem
// reconsultar a permissão nesse retorno, "negada" no estado fica travado no
// valor lido no boot e o banner nunca some no caminho que ele mesmo instrui
// (ir em Ajustes, habilitar, voltar), só num boot frio. `checkPermissions`
// (ao contrário de `requestPermissions`) só lê o estado atual, sem disparar
// dialogo do sistema, por isso pode ser chamado toda vez que o app volta ao
// primeiro plano.
async function reavaliarPermissaoAoVoltar(): Promise<void> {
  if (document.visibilityState !== "visible") return;
  try {
    const status = await LocalNotifications.checkPermissions();
    useNotificacao.getState().marcarNegada(status.display !== "granted");
  } catch {
    // Falha ao reconsultar não é sinal de que a permissão foi negada — mantém
    // o estado atual em vez de acender o banner por causa de um erro de bridge.
  }
}

// Só faz sentido no nativo: no web esse estado/banner não existe (o fluxo lá
// é Web Push, via descanso.api.ts). Guardado por flag de módulo pra registrar
// uma única vez mesmo se pedirPermissaoNotificacao for chamada mais de uma
// vez — não empilha listener por chamada.
function registrarListenerVisibilidade(): void {
  if (listenerVisibilidadeRegistrado || !Capacitor.isNativePlatform()) return;
  listenerVisibilidadeRegistrado = true;
  document.addEventListener("visibilitychange", () => {
    void reavaliarPermissaoAoVoltar();
  });
}

// Chamar uma vez, cedo (no boot do app nativo). O proprio iOS mostra o dialogo
// do sistema; nao precisa de gesto do usuario como o Web Push exige.
export async function pedirPermissaoNotificacao(): Promise<void> {
  registrarListenerVisibilidade();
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
    // Se a chamada em si falhar, não dá pra saber o estado real da permissão,
    // mas dá pra saber que não foi concedida — acende o banner pra não repetir,
    // na falha da própria chamada, o mesmo silêncio que essa mudança existe
    // pra fechar. Desfaz o latch pra um boot seguinte poder tentar de novo, em
    // vez de ficar marcado como "já pedida" pra sempre.
    permissaoPedida = false;
    useNotificacao.getState().marcarNegada(true);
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
