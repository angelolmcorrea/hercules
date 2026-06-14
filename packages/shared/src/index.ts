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

// --- Catálogo de exercícios (fatia 1) ---
export type OrigemExercicio = "catalogo" | "proprio";

export interface Exercicio {
  id: string;
  nome: string;
  grupoMuscular: string | null;
  descricao: string;
  demoImagens: string[];
  thumbUrl: string | null;
  descansoPadraoSeg: number;
  origem: OrigemExercicio;
  criadoEm: string;
}
