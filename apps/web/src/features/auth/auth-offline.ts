import type { MetodoConta, Plano, SessaoAtual } from "@hercules/shared";

export interface AuthPersistido {
  usuario: string;
  admin: boolean;
  metodo: MetodoConta;
  email: string | null;
  boasVindas: boolean;
  plano: Plano | null; // null: salvo por versão antiga do app
  playContaId: string | null;
}
export type ResultadoAuth =
  | { tipo: "ok"; conta: SessaoAtual }
  | { tipo: "deslogar" }
  | { tipo: "offline" };

// Decide o estado de auth a partir do resultado do /auth/check e do que está salvo:
// 200 usa o novo; 401 desloga; erro de rede (offline) mantém o salvo.
export function resolverAuth(r: ResultadoAuth, persistido: AuthPersistido | null): AuthPersistido | null {
  if (r.tipo === "ok") {
    const { usuario, admin, metodo, email, boasVindas, plano, playContaId } = r.conta;
    return { usuario, admin, metodo, email, boasVindas, plano: plano ?? null, playContaId: playContaId ?? null };
  }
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
    if (typeof a.usuario !== "string" || typeof a.admin !== "boolean") return null;
    // Salvo por versão antiga: faltam os campos novos.
    return { usuario: a.usuario, admin: a.admin, metodo: a.metodo ?? "usuario", email: a.email ?? null, boasVindas: a.boasVindas ?? false, plano: a.plano ?? null, playContaId: a.playContaId ?? null };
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
