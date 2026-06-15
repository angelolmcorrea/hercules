import type { FastifyInstance } from "fastify";
import webpush from "web-push";
import type { PushSubscriptionDTO } from "@hercules/shared";
import { config } from "../config.js";
import * as pushDb from "../db/push.js";

export async function pushRoutes(app: FastifyInstance): Promise<void> {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
  }

  // O front pede a chave pública pra montar a subscription no browser.
  app.get("/api/v1/push/vapid-public-key", async () => ({ key: config.vapidPublicKey }));

  // Salva a inscrição do device.
  app.post("/api/v1/push/subscribe", async (req, reply) => {
    const sub = req.body as PushSubscriptionDTO;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return reply.code(400).send({ error: "subscription inválida" });
    }
    await pushDb.salvar(req.usuario!.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth);
    return reply.code(201).send({ ok: true });
  });

  // Remove a inscrição do device (cancelar push).
  app.post("/api/v1/push/unsubscribe", async (req, reply) => {
    const b = req.body as { endpoint?: string };
    if (b?.endpoint) await pushDb.remover(b.endpoint);
    return reply.code(204).send();
  });

  // Dispara uma notificação de teste pra TODAS as inscrições, após `delaySeg`
  // segundos (default 5) — tempo pra bloquear a tela e ver chegar no lock screen.
  // Subscriptions mortas (404/410) são removidas.
  app.post("/api/v1/push/test", async (req, reply) => {
    const corpo = (req.body ?? {}) as { delaySeg?: number };
    const delayMs = Math.max(0, Math.min(60, corpo.delaySeg ?? 5)) * 1000;
    const subs = await pushDb.listarDe(req.usuario!.id);
    const payload = JSON.stringify({ title: "Hércules", body: "Notificação de teste — funcionou!" });

    setTimeout(() => {
      for (const s of subs) {
        webpush
          .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
          .catch(async (err: { statusCode?: number }) => {
            if (err.statusCode === 404 || err.statusCode === 410) await pushDb.remover(s.endpoint);
          });
      }
    }, delayMs);

    return reply.send({ agendados: subs.length, delaySeg: delayMs / 1000 });
  });
}
