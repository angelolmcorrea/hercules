/// <reference lib="webworker" />
import { precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { NetworkFirst, CacheFirst, NetworkOnly } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: unknown[] };

precacheAndRoute(self.__WB_MANIFEST);

// Atualização sob demanda: o SW novo fica em "waiting" até o app pedir (banner
// "Atualizar"). Aí o registerSW manda SKIP_WAITING e nós assumimos + recarregamos.
self.addEventListener("message", (event) => {
  if ((event.data as { type?: string } | null)?.type === "SKIP_WAITING") void self.skipWaiting();
});

// /auth/check nunca é cacheado: offline ele falha de propósito e o app usa a sessão local.
registerRoute(({ url }) => url.pathname === "/api/v1/auth/check", new NetworkOnly());

// GET /api/* -> NetworkFirst (online atualiza o cache; offline serve o último visto).
registerRoute(
  ({ url, request }) => url.pathname.startsWith("/api/") && request.method === "GET",
  new NetworkFirst({ cacheName: "hercules-api" }),
);

// Imagens dos exercícios -> CacheFirst, sob demanda, com limite/expiração.
// Vídeo (.mp4) fica de fora de propósito: o <video> pede por Range (206) e o Safari/iOS
// só toca se a resposta honrar o Range; o CacheFirst devolveria o arquivo inteiro (200) e
// a Cache API nem aceita guardar 206. O MP4 vai direto à rede (cache HTTP do navegador).
registerRoute(
  ({ url }) => url.pathname.startsWith("/exercicios-media/") && !url.pathname.endsWith(".mp4"),
  new CacheFirst({
    cacheName: "hercules-midia",
    plugins: [new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  }),
);

self.addEventListener("push", (event) => {
  const data = (() => {
    try {
      return event.data?.json() as { title?: string; body?: string };
    } catch {
      return { title: "Hércules", body: event.data?.text() ?? "" };
    }
  })();
  // silent:false + vibrate fazem o SO emitir o som padrão de notificação e vibrar
  // (web push não permite som customizado). tag+renotify re-alertam no fim do descanso
  // mesmo se houver uma notificação anterior. O bipe in-app fica no TimerDescanso.
  const opcoes: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: data.body ?? "",
    icon: "/pwa-192.png",
    badge: "/pwa-192.png",
    silent: false,
    vibrate: [200, 100, 200],
    tag: "descanso",
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(data.title ?? "Hércules", opcoes));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/"));
});
