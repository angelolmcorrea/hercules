export interface AuthPersistido {
  usuario: string;
  admin: boolean;
}
export type ResultadoAuth =
  | { tipo: "ok"; usuario: string; admin: boolean }
  | { tipo: "deslogar" }
  | { tipo: "offline" };

// Decide o estado de auth a partir do resultado do /auth/check e do que está salvo:
// 200 usa o novo; 401 desloga; erro de rede (offline) mantém o salvo.
export function resolverAuth(r: ResultadoAuth, persistido: AuthPersistido | null): AuthPersistido | null {
  if (r.tipo === "ok") return { usuario: r.usuario, admin: r.admin };
  if (r.tipo === "deslogar") return null;
  return persistido;
}

const CHAVE = "hercules.auth";
export function salvarAuth(a: AuthPersistido): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(a)); } catch { /* quota/privado: ignora */ }
}
export function carregarAuth(): AuthPersistido | null {
  try {
    const raw = localStorage.getItem(CHAVE);
    if (!raw) return null;
    const a = JSON.parse(raw) as Partial<AuthPersistido>;
    return typeof a.usuario === "string" && typeof a.admin === "boolean" ? { usuario: a.usuario, admin: a.admin } : null;
  } catch { return null; }
}
export function limparAuth(): void {
  try { localStorage.removeItem(CHAVE); } catch { /* ignora */ }
}

// Limpa o cache de respostas da API (SW NetworkFirst), pra um usuário não ver
// dados cacheados de outro no mesmo aparelho. Chamado ao logar e ao deslogar.
export async function limparCacheApi(): Promise<void> {
  try { if (typeof caches !== "undefined") await caches.delete("hercules-api"); } catch { /* ignora */ }
}
