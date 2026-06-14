// Tipos e DTOs compartilhados entre `api` e `web` — Hércules v1.
// Fonte única dos contratos; evita duplicar interface entre back e front.

// --- Healthcheck (fatia 0) ---
export interface HealthResponse {
  status: "ok";
  service: string;
  db: "up" | "down";
  timestamp: string;
}

// --- Web Push (fatia 0) ---
// Formato devolvido por PushSubscription.toJSON() no browser.
export interface PushSubscriptionDTO {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
