import webpush from "web-push";
import { config } from "../config.js";
import * as pushDb from "../db/push.js";

let configurado = false;
function garantirVapid(): boolean {
  if (configurado) return true;
  if (!config.vapidPublicKey || !config.vapidPrivateKey) return false;
  webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
  configurado = true;
  return true;
}

// Dispara uma notificação pra todas as inscrições de UM usuário. Subscriptions
// mortas (404/410) são removidas. Retorna quantas foram enviadas com sucesso.
export async function enviarParaUsuario(usuarioId: string, titulo: string, corpo: string): Promise<number> {
  if (!garantirVapid()) return 0;
  const subs = await pushDb.listarDe(usuarioId);
  const payload = JSON.stringify({ title: titulo, body: corpo });
  let enviados = 0;
  await Promise.all(
    subs.map((s) =>
      webpush
        .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
        .then(() => { enviados++; })
        .catch(async (err: { statusCode?: number }) => {
          if (err.statusCode === 404 || err.statusCode === 410) await pushDb.remover(s.endpoint);
        }),
    ),
  );
  return enviados;
}
