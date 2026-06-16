# Offline Etapa 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans. Steps usam checkbox (`- [ ]`).

**Goal:** Com o app já aberto online uma vez, ele abre offline sem deslogar, mostra os últimos dados (fichas/catálogo/histórico/imagens), continua um treino já iniciado, e avisa que está sem conexão.

**Architecture:** Runtime caching no Service Worker (NetworkFirst pra `GET /api`, CacheFirst pras imagens); auth confia na sessão local quando offline (distingue 401 de erro de rede); cache da API é limpo ao trocar de usuário; indicador discreto de offline.

**Tech Stack:** React + Vite, vite-plugin-pwa (injectManifest), workbox-routing/strategies/expiration, tsx pra testes.

**Spec:** `docs/superpowers/specs/2026-06-16-offline-etapa1-design.md`

---

## File Structure

- `apps/web/src/features/auth/auth-offline.ts` (novo) — tipos + `resolverAuth` (pura) + persistência (`salvarAuth`/`carregarAuth`/`limparAuth`) + `limparCacheApi`.
- `apps/web/scripts/test-auth-offline.ts` (novo) — teste de `resolverAuth`.
- `apps/web/src/features/auth/auth.api.ts` (mod) — `checarAuth` retorna `ResultadoAuth` (ok/deslogar/offline).
- `apps/web/src/features/auth/useAuth.ts` (mod) — usa `resolverAuth` + persistência; `setLogado` persiste e limpa cache.
- `apps/web/src/features/auth/AuthGate.tsx` (mod) — monta `IndicadorOffline`; logout limpa persistência + cache.
- `apps/web/src/lib/use-online.ts` (novo) — hook de estado online.
- `apps/web/src/components/IndicadorOffline.tsx` (novo) — faixa discreta.
- `apps/web/src/sw.ts` (mod) — runtime caching.
- `apps/web/package.json` (mod) — deps workbox + script de teste.

---

## Task 1: Auth offline (lógica pura + persistência)

**Files:** Create `apps/web/src/features/auth/auth-offline.ts`, `apps/web/scripts/test-auth-offline.ts`. Modify `apps/web/package.json`.

- [ ] **Step 1: Teste que falha** — `apps/web/scripts/test-auth-offline.ts`

```ts
import assert from "node:assert/strict";
import { resolverAuth, type ResultadoAuth } from "../src/features/auth/auth-offline.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

t("200 ok -> usa o novo usuario", () => {
  const r: ResultadoAuth = { tipo: "ok", usuario: "angelo", admin: true };
  assert.deepEqual(resolverAuth(r, null), { usuario: "angelo", admin: true });
});
t("401 -> desloga (null) mesmo com persistido", () => {
  assert.equal(resolverAuth({ tipo: "deslogar" }, { usuario: "angelo", admin: true }), null);
});
t("offline -> mantem o persistido", () => {
  assert.deepEqual(resolverAuth({ tipo: "offline" }, { usuario: "joao", admin: false }), { usuario: "joao", admin: false });
});
t("offline sem persistido -> null (cai no login)", () => {
  assert.equal(resolverAuth({ tipo: "offline" }, null), null);
});
console.log(`\n${ok} OK`);
```

- [ ] **Step 2: Rodar e ver falhar** — `cd apps/web && npx tsx scripts/test-auth-offline.ts` (módulo não existe).

- [ ] **Step 3: Implementar** — `apps/web/src/features/auth/auth-offline.ts`

```ts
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
  try { localStorage.setItem(CHAVE, JSON.stringify(a)); } catch { /* ignora */ }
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
```

- [ ] **Step 4: Rodar e ver passar** — `cd apps/web && npx tsx scripts/test-auth-offline.ts` (4 OK). Adicionar `"test:auth-offline": "tsx scripts/test-auth-offline.ts"` em `apps/web/package.json`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/auth/auth-offline.ts apps/web/scripts/test-auth-offline.ts apps/web/package.json
git commit -m "feat(web): logica/persistencia de auth offline"
```

---

## Task 2: Integrar auth offline

**Files:** Modify `apps/web/src/features/auth/auth.api.ts`, `apps/web/src/features/auth/useAuth.ts`, `apps/web/src/features/auth/AuthGate.tsx`.

- [ ] **Step 1: `auth.api.ts`** — `checarAuth` passa a distinguir 401 de rede. Importar `ApiError` de `../../services/api.ts` e `ResultadoAuth` de `./auth-offline.ts`:

```ts
import type { ResultadoAuth } from "./auth-offline.ts";
import { apiFetch, ApiError } from "../../services/api.ts";
// ... mantém login/logout/trocarSenha ...
export const checarAuth = async (): Promise<ResultadoAuth> => {
  try {
    const r = await apiFetch<{ usuario: string; admin: boolean }>("/api/v1/auth/check");
    return { tipo: "ok", usuario: r.usuario, admin: r.admin };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { tipo: "deslogar" };
    return { tipo: "offline" };
  }
};
```
(Confirme que `apps/web/src/services/api.ts` re-exporta `ApiError` — se não, importe de `../../services/api-error.ts`.)

- [ ] **Step 2: `useAuth.ts`** — usar `resolverAuth` + persistência; `setLogado` persiste e limpa o cache da API:

```ts
import { create } from "zustand";
import { checarAuth } from "./auth.api.ts";
import { resolverAuth, salvarAuth, carregarAuth, limparAuth, limparCacheApi } from "./auth-offline.ts";
interface AuthState {
  usuario: string | null;
  admin: boolean;
  carregando: boolean;
  carregar: () => Promise<void>;
  setLogado: (usuario: string, admin: boolean) => void;
  limpar: () => void;
}
export const useAuth = create<AuthState>((set) => ({
  usuario: null,
  admin: false,
  carregando: true,
  carregar: async () => {
    const estado = resolverAuth(await checarAuth(), carregarAuth());
    if (estado) salvarAuth(estado); else limparAuth();
    set({ usuario: estado?.usuario ?? null, admin: estado?.admin ?? false, carregando: false });
  },
  setLogado: (usuario, admin) => { salvarAuth({ usuario, admin }); void limparCacheApi(); set({ usuario, admin }); },
  limpar: () => { limparAuth(); set({ usuario: null, admin: false }); },
}));
```

- [ ] **Step 3: `AuthGate.tsx`** — no logout (botão Sair fica em ContaPage, que chama `logout()` + `limpar()`), garantir que o cache da API é limpo. Ajustar a `sair()` na `ContaPage.tsx` para `await limparCacheApi()` após o logout — **mas** como `ContaPage` já chama `location.reload()`, basta adicionar a limpeza ali. Edite `apps/web/src/routes/ContaPage.tsx` `sair()`:

```ts
import { limparCacheApi } from "../features/auth/auth-offline.ts";
// ...
async function sair() { await logout().catch(() => {}); await limparCacheApi(); limpar(); nav("/", { replace: true }); location.reload(); }
```

- [ ] **Step 4: Typecheck + teste**

Run: `cd apps/web && npm run typecheck && npm run test:auth-offline`
Expected: typecheck limpo; 4 OK.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/auth/auth.api.ts apps/web/src/features/auth/useAuth.ts apps/web/src/routes/ContaPage.tsx
git commit -m "feat(web): auth nao desloga offline + limpa cache ao trocar usuario"
```

---

## Task 3: Runtime caching no Service Worker

**Files:** Modify `apps/web/src/sw.ts`, `apps/web/package.json`.

- [ ] **Step 1: Instalar deps** — `cd apps/web && corepack pnpm add -D workbox-routing workbox-strategies workbox-expiration`

- [ ] **Step 2: Editar `apps/web/src/sw.ts`** — adicionar runtime caching antes dos handlers de push:

```ts
/// <reference lib="webworker" />
import { precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { NetworkFirst, CacheFirst, NetworkOnly } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: unknown[] };

precacheAndRoute(self.__WB_MANIFEST);

// /auth/check nunca é cacheado: offline ele falha de propósito e o app usa a sessão local.
registerRoute(({ url }) => url.pathname === "/api/v1/auth/check", new NetworkOnly());

// GET /api/* -> NetworkFirst (online atualiza o cache; offline serve o último visto).
registerRoute(
  ({ url, request }) => url.pathname.startsWith("/api/") && request.method === "GET",
  new NetworkFirst({ cacheName: "hercules-api" }),
);

// Imagens dos exercícios -> CacheFirst, sob demanda, com limite/expiração.
registerRoute(
  ({ url }) => url.pathname.startsWith("/exercicios-media/"),
  new CacheFirst({
    cacheName: "hercules-midia",
    plugins: [new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  }),
);
```
(Manter os handlers de `push`/`notificationclick` existentes logo abaixo, sem alterá-los.)

- [ ] **Step 3: Build (confirma que o SW compila com as estratégias)**

Run: `cd apps/web && corepack pnpm build`
Expected: build sem erros; saída do PWA gera `dist/sw.js`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/sw.ts apps/web/package.json apps/web/pnpm-lock.yaml ../../pnpm-lock.yaml
git commit -m "feat(pwa): runtime caching (api NetworkFirst + imagens CacheFirst)"
```

---

## Task 4: Indicador de offline

**Files:** Create `apps/web/src/lib/use-online.ts`, `apps/web/src/components/IndicadorOffline.tsx`. Modify `apps/web/src/features/auth/AuthGate.tsx`.

- [ ] **Step 1: Hook** — `apps/web/src/lib/use-online.ts`

```ts
import { useEffect, useState } from "react";

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const aoOnline = (): void => setOnline(true);
    const aoOffline = (): void => setOnline(false);
    window.addEventListener("online", aoOnline);
    window.addEventListener("offline", aoOffline);
    return () => {
      window.removeEventListener("online", aoOnline);
      window.removeEventListener("offline", aoOffline);
    };
  }, []);
  return online;
}
```

- [ ] **Step 2: Componente** — `apps/web/src/components/IndicadorOffline.tsx`

```tsx
import { useOnline } from "../lib/use-online.ts";

export function IndicadorOffline() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 bg-amber-950/95 px-4 py-1 text-center text-xs text-amber-300 backdrop-blur">
      Sem conexão — suas alterações salvam sozinhas quando voltar
    </div>
  );
}
```

- [ ] **Step 3: Montar no `AuthGate.tsx`** — quando logado, renderizar o indicador junto com o conteúdo. Localize o `return` que entrega `children` (logado) e troque por:

```tsx
import { IndicadorOffline } from "../../components/IndicadorOffline.tsx";
// ...
if (usuarioLogado !== null) return <><IndicadorOffline />{children}</>;
```

- [ ] **Step 4: Typecheck + build**

Run: `cd apps/web && npm run typecheck && corepack pnpm build`
Expected: limpos.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/use-online.ts apps/web/src/components/IndicadorOffline.tsx apps/web/src/features/auth/AuthGate.tsx
git commit -m "feat(web): indicador discreto de offline"
```

---

## Task 5: Validação final + deploy

- [ ] **Step 1:** `cd <repo> && corepack pnpm -r build`; `cd apps/api && node dist/server.js` (sobe? `/health` ok? Ctrl-C). (O backend não muda nesta fatia, mas confirma o bundle.)
- [ ] **Step 2:** `cd apps/web && npm run test:auth-offline && npm run test:proxima && npm run test:timer` — todos verdes.
- [ ] **Step 3:** commit/push pendentes; deploy `& "$env:TEMP\deploy-hercules-host.ps1"`; `HEALTH OK`.
- [ ] **Step 4: Validação manual no iPhone (modo avião)** — abrir o app (não desloga), ver fichas/exercícios/histórico, abrir um exercício já visto (imagem aparece), continuar um treino iniciado (registrar série → voltar online → confirmar sync), e ver o indicador de offline. **Atenção:** o SW novo só assume após fechar todas as instâncias do app (gotcha iOS).
- [ ] **Step 5:** atualizar HANDOFF/pedidos.

---

## Self-review

- **Cobertura da spec:** §2 SW cache → Task 3; §3 auth offline → Tasks 1+2; §4 limpeza por usuário → Tasks 1 (`limparCacheApi`) + 2 (`setLogado`/`sair`); §5 indicador → Task 4; §6 continuar treino offline → vem do cache (Task 3, sem código); §7 testes → Task 1 (puro) + Task 5 (manual).
- **Consistência:** nomes de cache `hercules-api`/`hercules-midia` iguais no SW (Task 3) e no `limparCacheApi` (Task 1); `ResultadoAuth`/`resolverAuth`/`AuthPersistido` usados igual nas Tasks 1 e 2.
- **Sem placeholders:** todos os steps têm código/comandos concretos.
