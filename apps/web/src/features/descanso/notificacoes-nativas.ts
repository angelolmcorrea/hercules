import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { idParaNumero } from "./id-numerico.ts";
import { useNotificacao } from "./useNotificacao.ts";
import { ehAndroid } from "../../lib/plataforma.ts";
import { CANAL_DESCANSO, montarNotificacao } from "./regras-aviso.ts";

let permissaoPedida = false;
let listenerRetornoRegistrado = false;

async function podeAlarmeExato(): Promise<boolean> {
  if (!ehAndroid()) return false;
  try {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
  } catch {
    return false;
  }
}

async function reavaliarAlarmeExato(): Promise<void> {
  if (!ehAndroid()) return;
  useNotificacao.getState().marcarAlarmeAproximado(!(await podeAlarmeExato()));
}

// Som e vibração do canal ficam fixos depois de criado: para mudar, criar outro id.
async function prepararAndroid(): Promise<void> {
  if (!ehAndroid()) return;
  await LocalNotifications.createChannel({
    id: CANAL_DESCANSO,
    name: "Fim do descanso",
    description: "Avisa quando o descanso entre séries termina",
    importance: 4,
    visibility: 1,
    vibration: true,
  });
  await reavaliarAlarmeExato();
}

export async function abrirConfiguracaoAlarmeExato(): Promise<void> {
  await LocalNotifications.changeExactNotificationSetting();
  await reavaliarAlarmeExato();
}

// O iOS não mata o processo (nem a heap JS) quando o app só vai pro segundo
// plano — abrir os Ajustes do sistema e voltar é exatamente esse caso. Sem
// reconsultar a permissão nesse retorno, "negada" no estado fica travado no
// valor lido no boot e o banner nunca some no caminho que ele mesmo instrui
// (ir em Ajustes, habilitar, voltar), só num boot frio. `checkPermissions`
// (ao contrário de `requestPermissions`) só lê o estado atual, sem disparar
// dialogo do sistema, por isso pode ser chamado toda vez que o app volta ao
// primeiro plano.
async function reavaliarPermissaoAoVoltar(): Promise<void> {
  try {
    await reavaliarAlarmeExato();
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
//
// Dois eventos, não um: dentro da WKWebView embutida pelo Capacitor, a Page
// Visibility API padrão ("visibilitychange") não tem garantia de disparar
// quando é o *app hospedeiro* que vai pro segundo/primeiro plano (botão home,
// app switcher, abrir os Ajustes) — só quando é a página/aba em si que muda
// de visibilidade, o que não é bem o caso aqui. Por isso a bridge nativa do
// Capacitor dispara o próprio evento DOM "resume" nessa transição (visto
// direto no source: CapacitorBridge.swift observa
// UIScene.willEnterForegroundNotification e chama
// triggerDocumentJSEvent("resume")) — é o sinal confiável. "visibilitychange"
// fica como reforço: não custa nada, cobre o caso em que a WebView reportar
// visibilidade normalmente, e mantém o comportamento são se esse contrato do
// Capacitor mudar.
function registrarListenersRetornoAoPrimeiroPlano(): void {
  if (listenerRetornoRegistrado || !Capacitor.isNativePlatform()) return;
  listenerRetornoRegistrado = true;
  document.addEventListener("resume", () => {
    // "resume" só dispara ao voltar pro primeiro plano (nunca ao sair) — sem
    // guarda de visibilityState aqui: nesse ponto do ciclo de vida da
    // WKWebView, document.visibilityState pode ainda não ter virado "visible"
    // (a ordem entre "resume" e "visibilitychange" não é garantida), e uma
    // guarda checando "visible" reintroduziria o bug original nesse caminho.
    void reavaliarPermissaoAoVoltar();
  });
  document.addEventListener("visibilitychange", () => {
    // Aqui sim a guarda faz sentido: "visibilitychange" dispara nas duas
    // direções (indo e voltando), e só a volta ("visible") interessa.
    if (document.visibilityState !== "visible") return;
    void reavaliarPermissaoAoVoltar();
  });
}

// Chamar uma vez, cedo (no boot do app nativo). O proprio iOS mostra o dialogo
// do sistema; nao precisa de gesto do usuario como o Web Push exige.
export async function pedirPermissaoNotificacao(): Promise<void> {
  registrarListenersRetornoAoPrimeiroPlano();
  if (permissaoPedida) return;
  permissaoPedida = true;
  try {
    await prepararAndroid();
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
  const quando = new Date(Date.now() + atrasoSeg * 1000);
  const exato = await podeAlarmeExato();
  await LocalNotifications.schedule({
    notifications: [montarNotificacao({ id: idParaNumero(id), titulo, corpo, quando, android: ehAndroid(), exato })],
  });
}

export async function cancelarDescansoNativo(id: string): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: idParaNumero(id) }] });
}
