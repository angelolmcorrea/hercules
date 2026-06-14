import { apiFetch } from "../../services/api.ts";
import type { PushSubscriptionDTO } from "@hercules/shared";

// Converte a chave VAPID (base64url) pro formato que o PushManager exige.
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// Pré-requisito iOS: o app precisa estar INSTALADO na tela inicial e a permissão
// concedida por gesto do usuário (este botão). Sem isso, o iOS não entrega push.
export async function ativarNotificacoes(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Este navegador não suporta Web Push (no iPhone, instale o app na tela inicial primeiro).");
  }
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("Permissão de notificação negada.");

  const reg = await navigator.serviceWorker.ready;
  const { key } = await apiFetch<{ key: string }>("/api/v1/push/vapid-public-key");
  if (!key) throw new Error("Servidor sem VAPID configurada.");

  const existente = await reg.pushManager.getSubscription();
  const sub =
    existente ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key) as unknown as BufferSource,
    }));

  const json = sub.toJSON() as unknown as PushSubscriptionDTO;
  await apiFetch("/api/v1/push/subscribe", {
    method: "POST",
    body: { endpoint: json.endpoint, keys: json.keys },
  });
}

export async function testarNotificacao(delaySeg: number): Promise<{ agendados: number }> {
  return apiFetch<{ agendados: number }>("/api/v1/push/test", { method: "POST", body: { delaySeg } });
}

export async function estaInscrito(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) !== null;
}

export async function desativarNotificacoes(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await apiFetch("/api/v1/push/unsubscribe", { method: "POST", body: { endpoint } });
}
