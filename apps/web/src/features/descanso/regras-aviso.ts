import type { LocalNotificationSchema } from "@capacitor/local-notifications";

export const CANAL_DESCANSO = "descanso";

// No Android os timers da página seguem com a tela apagada: o cronômetro zera junto
// com o alarme e, se cancelasse, apagaria o aviso que estava para tocar.
export function deveCancelarAviso(p: { pulou: boolean; android: boolean; oculto: boolean }): boolean {
  return p.pulou || !p.android || !p.oculto;
}

export function montarNotificacao(p: {
  id: number; titulo: string; corpo: string; quando: Date; android: boolean; exato: boolean;
}): LocalNotificationSchema {
  const base = { id: p.id, title: p.titulo, body: p.corpo };
  if (!p.android) {
    // No iOS, sem "sound" a notificação chega muda. "default" não é um arquivo do
    // pacote, e o sistema cai no som padrão.
    return { ...base, schedule: { at: p.quando }, sound: "default" };
  }
  return {
    ...base,
    // Som e vibração vêm do canal no Android.
    channelId: CANAL_DESCANSO,
    schedule: { at: p.quando, allowWhileIdle: true },
    // Com true e sem permissão, o plugin abre a configuração do sistema na hora.
    isExactNotification: p.exato,
  };
}
