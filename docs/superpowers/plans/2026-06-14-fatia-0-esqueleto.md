# Hércules — Fatia 0: Esqueleto + pipeline de Web Push — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ter um PWA instalável no iPhone do Angelo, servido pela API na VM, com o pipeline de Web Push provado de ponta a ponta (notificação chegando na tela bloqueada) — a parte mais arriscada do app validada primeiro.

**Architecture:** Monorepo pnpm espelhando o Berim (`apps/api` Fastify + `apps/web` Vite/React PWA + `packages/shared` tipos). Banco Postgres acessado com `pg` (sem ORM) e migrations SQL via `node-pg-migrate`. Push via biblioteca `web-push` (VAPID); o Service Worker (custom, via `vite-plugin-pwa` injectManifest) trata o evento `push` e mostra a notificação. Sem auth nesta fatia (uso pessoal; gate fica pra depois se expor à internet).

**Tech Stack:** Node 24, pnpm 10, TypeScript 6 (ESM, strict), Fastify 5, pg 8, node-pg-migrate 8, web-push, Vite 8, React 19, vite-plugin-pwa 1, Tailwind 4. Deploy: WinSW na VM Windows (`192.168.1.67`).

**Local do repo:** `C:\Cerberus\repos\hercules` (fora do vault). Todos os caminhos abaixo são relativos a essa raiz salvo indicação contrária.

**Convenções herdadas do Berim (seguir à risca):** ESM com import `.js` explícito; comentários e nomes de banco em português; tabelas/colunas `snake_case`, código `camelCase`; `id BIGSERIAL` (pg devolve int8 como string → `Number()`); factory `buildApp()` que não ouve porta (permite `app.inject()` nos smokes); pool `pg` singleton e nullable (sem `DATABASE_URL` a API sobe e o health reporta `db:"down"`); smoke tests em `scripts/smoke-*.ts` com helper `check()` + `process.exit`.

---

## Estrutura de arquivos (o que cada um faz)

```
hercules/
├── package.json                      # scripts root (dev/build/migrate via pnpm -r)
├── pnpm-workspace.yaml               # apps/* e packages/*
├── tsconfig.base.json                # TS strict, NodeNext, compartilhado
├── .gitignore                        # node_modules, dist, .env, dev-dist, .superpowers
├── docs/superpowers/
│   ├── specs/2026-06-14-hercules-design.md   # cópia do DESIGN_V1 do vault (Task 1)
│   └── plans/2026-06-14-fatia-0-esqueleto.md # cópia deste plano (Task 1)
├── packages/shared/
│   ├── package.json                  # @hercules/shared
│   ├── tsconfig.json
│   └── src/index.ts                  # HealthResponse, PushSubscriptionDTO
└── apps/
    ├── api/
    │   ├── package.json              # @hercules/api (fastify, pg, node-pg-migrate, web-push)
    │   ├── tsconfig.json
    │   ├── .env.example
    │   ├── migrations/
    │   │   └── <ts>_init_push.sql    # tabela push_subscriptions
    │   ├── scripts/
    │   │   ├── smoke-health.ts       # inject GET /health
    │   │   └── smoke-push.ts         # subscribe + vapid-public-key (exige DB)
    │   └── src/
    │       ├── server.ts             # listen
    │       ├── app.ts                # buildApp(): cors, static, rotas
    │       ├── config.ts             # env centralizado (porta, DB, VAPID)
    │       ├── db/
    │       │   ├── pool.ts           # Pool pg singleton + pingDb()
    │       │   └── push.ts           # salvar()/listarTodas() de subscriptions
    │       └── routes/
    │           ├── health.ts         # GET /health
    │           └── push.ts           # vapid-public-key, subscribe, test
    └── web/
        ├── package.json              # @hercules/web (react, vite-plugin-pwa, tailwind)
        ├── tsconfig.json
        ├── index.html
        ├── vite.config.ts            # PWA injectManifest + proxy /api
        ├── public/pwa-192.png, pwa-512.png   # ícones do app
        └── src/
            ├── main.tsx              # React + Query + Router + registerSW
            ├── App.tsx               # Home com botões Ativar/Testar notificações
            ├── index.css             # Tailwind
            ├── sw.ts                 # Service Worker: precache + evento push
            ├── services/api.ts       # apiFetch<T>()
            └── features/push/push.ts # ativarNotificacoes(), testarNotificacao()
```

---

## Task 1: Scaffold do monorepo + pacote shared

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`
- Create: `docs/superpowers/specs/2026-06-14-hercules-design.md`, `docs/superpowers/plans/2026-06-14-fatia-0-esqueleto.md` (cópias dos docs do vault)

- [ ] **Step 1: Criar a pasta do repo e inicializar git**

```powershell
New-Item -ItemType Directory -Force C:\Cerberus\repos\hercules | Out-Null
Set-Location C:\Cerberus\repos\hercules
git init
```

- [ ] **Step 2: Criar `pnpm-workspace.yaml`**

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

- [ ] **Step 3: Criar `package.json` (raiz)**

```json
{
  "name": "hercules",
  "version": "0.0.0",
  "private": true,
  "description": "Hércules — app pessoal de treino (academia + corrida GPS + descanso na tela bloqueada). Cliente: Projetos Particulares.",
  "license": "UNLICENSED",
  "engines": { "node": ">=24" },
  "packageManager": "pnpm@10.18.2",
  "scripts": {
    "dev": "pnpm -r --parallel dev",
    "build": "pnpm -r build",
    "typecheck": "pnpm -r typecheck",
    "dev:api": "pnpm --filter @hercules/api dev",
    "dev:web": "pnpm --filter @hercules/web dev",
    "migrate": "pnpm --filter @hercules/api migrate",
    "migrate:up": "pnpm --filter @hercules/api migrate:up",
    "migrate:create": "pnpm --filter @hercules/api migrate:create"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["esbuild", "@tailwindcss/oxide"]
  }
}
```

- [ ] **Step 4: Criar `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2023"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "sourceMap": true
  }
}
```

- [ ] **Step 5: Criar `.gitignore`**

```
node_modules/
dist/
build/
coverage/
.env
.env.*
!.env.example
.vite/
dev-dist/
*.log
.DS_Store
Thumbs.db
.superpowers/
```

- [ ] **Step 6: Criar o pacote shared — `packages/shared/package.json`**

```json
{
  "name": "@hercules/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "build": "tsc --noEmit"
  },
  "devDependencies": { "typescript": "^6.0.0" }
}
```

- [ ] **Step 7: Criar `packages/shared/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": "src", "noEmit": true },
  "include": ["src"]
}
```

- [ ] **Step 8: Criar `packages/shared/src/index.ts`**

```typescript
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
```

- [ ] **Step 9: Copiar os docs do vault pro repo**

Copia a spec e este plano pro repo (ficam versionados junto do código; o vault continua sendo a fonte canônica dos docs de produto).

```powershell
New-Item -ItemType Directory -Force C:\Cerberus\repos\hercules\docs\superpowers\specs | Out-Null
New-Item -ItemType Directory -Force C:\Cerberus\repos\hercules\docs\superpowers\plans | Out-Null
$base = "C:\Cerberus\Cerberus\03_CLIENTES\PROJETOS_PARTICULARES\PRODUTOS\04_HERCULES"
Copy-Item "$base\DESIGN_V1.md" "C:\Cerberus\repos\hercules\docs\superpowers\specs\2026-06-14-hercules-design.md"
Copy-Item "$base\PLANO_FATIA_0_esqueleto.md" "C:\Cerberus\repos\hercules\docs\superpowers\plans\2026-06-14-fatia-0-esqueleto.md"
```

- [ ] **Step 10: Instalar deps e checar que o workspace resolve**

Run:
```powershell
corepack pnpm install
corepack pnpm --filter @hercules/shared typecheck
```
Expected: `pnpm install` cria o lockfile sem erro; o typecheck do shared passa sem output de erro.

- [ ] **Step 11: Commit**

```powershell
git add -A
git commit -m "chore: scaffold do monorepo pnpm (shared + tsconfig base)"
```

---

## Task 2: API esqueleto + GET /health (TDD via smoke)

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/.env.example`
- Create: `apps/api/src/config.ts`, `apps/api/src/db/pool.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/routes/health.ts`
- Test: `apps/api/scripts/smoke-health.ts`

- [ ] **Step 1: Criar `apps/api/package.json`**

```json
{
  "name": "@hercules/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsup src/server.ts --format esm --target node22 --clean",
    "start": "node dist/server.js",
    "typecheck": "tsc --noEmit",
    "smoke": "tsx scripts/smoke-health.ts",
    "smoke:push": "tsx scripts/smoke-push.ts",
    "migrate": "node-pg-migrate -m migrations -j sql --envPath .env",
    "migrate:up": "node-pg-migrate up -m migrations -j sql --envPath .env",
    "migrate:down": "node-pg-migrate down -m migrations -j sql --envPath .env",
    "migrate:create": "node-pg-migrate create -m migrations -j sql"
  },
  "dependencies": {
    "@hercules/shared": "workspace:*",
    "@fastify/cors": "^11.0.0",
    "@fastify/static": "9.0.0",
    "dotenv": "^17.0.0",
    "fastify": "^5.0.0",
    "node-pg-migrate": "^8.0.0",
    "pg": "^8.11.0",
    "web-push": "^3.6.0"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "@types/pg": "^8.11.0",
    "@types/web-push": "^3.6.0",
    "pino-pretty": "^13.0.0",
    "tsup": "^8.0.0",
    "tsx": "^4.0.0",
    "typescript": "^6.0.0"
  }
}
```

- [ ] **Step 2: Criar `apps/api/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "rootDir": "src", "outDir": "dist", "noEmit": true },
  "include": ["src", "scripts"]
}
```

- [ ] **Step 3: Criar `apps/api/.env.example`**

```env
PORT=3001
NODE_ENV=development
DATABASE_URL=postgres://hercules:hercules@localhost:5432/hercules_dev
CORS_ORIGIN=http://localhost:5173
WEB_DIST_DIR=
MEDIA_EXERCICIOS_DIR=
# VAPID (gerados na Task 4 com `npx web-push generate-vapid-keys`)
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:angeloluizcorrea@gmail.com
```

- [ ] **Step 4: Criar `apps/api/src/config.ts`**

```typescript
import "dotenv/config";

export const isProd = process.env.NODE_ENV === "production";

export const config = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: process.env.DATABASE_URL ?? "",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  webDistDir: process.env.WEB_DIST_DIR ?? "",
  mediaExerciciosDir: process.env.MEDIA_EXERCICIOS_DIR ?? "",
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT ?? "mailto:exemplo@exemplo.com",
};
```

- [ ] **Step 5: Criar `apps/api/src/db/pool.ts`**

```typescript
import { Pool } from "pg";
import { config } from "../config.js";

// Pool único do Postgres. Null quando não há DATABASE_URL (permite subir a API
// em dev sem banco; o healthcheck reporta db:"down").
export const pool: Pool | null = config.databaseUrl
  ? new Pool({ connectionString: config.databaseUrl })
  : null;

export async function pingDb(): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 6: Criar `apps/api/src/routes/health.ts`**

```typescript
import type { FastifyInstance } from "fastify";
import type { HealthResponse } from "@hercules/shared";
import { pingDb } from "../db/pool.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (): Promise<HealthResponse> => ({
    status: "ok",
    service: "hercules-api",
    db: (await pingDb()) ? "up" : "down",
    timestamp: new Date().toISOString(),
  }));
}
```

- [ ] **Step 7: Criar `apps/api/src/app.ts` (sem a rota de push ainda — entra na Task 4)**

```typescript
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { config, isProd } from "./config.js";
import { healthRoutes } from "./routes/health.js";

export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger: isProd
      ? true
      : { transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } } },
  });

  app.register(cors, { origin: config.corsOrigin, credentials: true });

  app.register(healthRoutes);

  // Fotos de demonstração dos exercícios (catálogo seedado; entra na fatia 1).
  if (config.mediaExerciciosDir) {
    app.register(fastifyStatic, {
      root: path.resolve(config.mediaExerciciosDir),
      prefix: "/exercicios-media/",
      decorateReply: !config.webDistDir,
    });
  }

  // Em produção (VM) serve o build do front na mesma origem.
  if (config.webDistDir) {
    app.register(fastifyStatic, { root: path.resolve(config.webDistDir) });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api")) {
        return reply.sendFile("index.html");
      }
      return reply.code(404).send({ message: `Route ${req.method}:${req.url} not found`, error: "Not Found", statusCode: 404 });
    });
  }

  return app;
}
```

- [ ] **Step 8: Criar `apps/api/src/server.ts`**

```typescript
import { buildApp } from "./app.js";
import { config } from "./config.js";

const app = buildApp();

app
  .listen({ port: config.port, host: "0.0.0.0" })
  .then((addr) => app.log.info(`Hércules API ouvindo em ${addr}`))
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
```

- [ ] **Step 9: Escrever o smoke que FALHA — `apps/api/scripts/smoke-health.ts`**

```typescript
// Smoke da fatia 0: monta o app e injeta GET /health. Não abre porta nem exige
// banco — valida que o app sobe e a rota responde com o shape esperado.
import { buildApp } from "../src/app.js";

const app = buildApp();
const res = await app.inject({ method: "GET", url: "/health" });

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

const body = res.json() as { status?: string; service?: string; db?: string };
check("GET /health => 200", res.statusCode === 200, res.statusCode);
check("status = ok", body.status === "ok");
check("service = hercules-api", body.service === "hercules-api");
check("db é up|down", body.db === "up" || body.db === "down", body.db);

await app.close();
process.exit(falhas === 0 ? 0 : 1);
```

- [ ] **Step 10: Rodar o smoke e ver FALHAR (deps ainda não instaladas / imports faltando)**

Run:
```powershell
corepack pnpm install
corepack pnpm --filter @hercules/api smoke
```
Expected antes de instalar: erro de módulo não encontrado. Após `pnpm install`, se algum arquivo estiver faltando, falha de import. Objetivo desta etapa é confirmar que sem a implementação completa o smoke não passa.

- [ ] **Step 11: Garantir tudo no lugar e rodar o smoke até PASSAR**

Run:
```powershell
corepack pnpm --filter @hercules/api smoke
```
Expected: imprime `OK` em todas as linhas e sai com código 0. (Sem `DATABASE_URL`, `db` vem `down` — é o esperado nesta etapa; a checagem aceita `up|down`.)

- [ ] **Step 12: Commit**

```powershell
git add -A
git commit -m "feat(api): esqueleto Fastify + GET /health com smoke"
```

---

## Task 3: Banco local + migration `push_subscriptions`

**Files:**
- Create: `apps/api/migrations/<timestamp>_init_push.sql` (gerado pelo node-pg-migrate)

- [ ] **Step 1: Criar o banco e o usuário locais no Postgres**

(Postgres já instalado localmente — mesmo da stack do Berim. Ajuste o caminho do `psql` se a versão diferir.)

```powershell
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
& $psql -U postgres -h localhost -c "CREATE USER hercules WITH PASSWORD 'hercules';"
& $psql -U postgres -h localhost -c "CREATE DATABASE hercules_dev OWNER hercules;"
```
Expected: `CREATE ROLE` e `CREATE DATABASE` (ou erro "already exists" se rodar de novo — tudo bem).

- [ ] **Step 2: Criar o `.env` local da API a partir do exemplo**

```powershell
Copy-Item C:\Cerberus\repos\hercules\apps\api\.env.example C:\Cerberus\repos\hercules\apps\api\.env
```
Confirme que `DATABASE_URL=postgres://hercules:hercules@localhost:5432/hercules_dev` está no `.env`.

- [ ] **Step 3: Gerar o arquivo de migration**

Run:
```powershell
corepack pnpm --filter @hercules/api migrate:create -- --name init_push
```
Expected: cria `apps/api/migrations/<timestamp>_init_push.sql` com placeholders de Up/Down.

- [ ] **Step 4: Escrever o conteúdo da migration** (substituir o arquivo gerado)

```sql
-- Up Migration

-- Inscrições Web Push do(s) dispositivo(s) do Angelo. Guardamos endpoint + as
-- duas chaves (p256dh, auth) que o web-push precisa pra cifrar a notificação.
-- endpoint é único: re-subscrever do mesmo device faz upsert (ver db/push.ts).
CREATE TABLE push_subscriptions (
  id         BIGSERIAL PRIMARY KEY,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE push_subscriptions;
```

- [ ] **Step 5: Aplicar a migration**

Run:
```powershell
corepack pnpm --filter @hercules/api migrate:up
```
Expected: log `Migrating files: ... init_push` e `Migration complete!`.

- [ ] **Step 6: Confirmar a tabela e que o health agora vê o banco**

Run:
```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U hercules -h localhost -d hercules_dev -c "\d push_subscriptions"
corepack pnpm --filter @hercules/api smoke
```
Expected: o `\d` lista as colunas `id, endpoint, p256dh, auth, criado_em`; o smoke imprime `OK` e agora `db = up` (porque o `.env` tem `DATABASE_URL`).

- [ ] **Step 7: Commit**

```powershell
git add -A
git commit -m "feat(api): migration push_subscriptions + banco local"
```

---

## Task 4: Endpoints de Web Push (VAPID, subscribe, test) — TDD via smoke

**Files:**
- Create: `apps/api/src/db/push.ts`, `apps/api/src/routes/push.ts`
- Modify: `apps/api/src/app.ts` (registrar `pushRoutes`)
- Test: `apps/api/scripts/smoke-push.ts`

- [ ] **Step 1: Gerar as chaves VAPID e colocá-las no `.env`**

Run:
```powershell
Set-Location C:\Cerberus\repos\hercules\apps\api
corepack pnpm dlx web-push generate-vapid-keys
```
Copie o `Public Key` e o `Private Key` impressos pras variáveis `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` no `apps/api/.env`. (Guarde também pro `.env` da VM na Task 7.)

- [ ] **Step 2: Criar `apps/api/src/db/push.ts`**

```typescript
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

export interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

// Upsert por endpoint: re-subscrever do mesmo device atualiza as chaves.
export async function salvar(endpoint: string, p256dh: string, auth: string): Promise<void> {
  await db().query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth)
     VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [endpoint, p256dh, auth],
  );
}

export async function listarTodas(): Promise<PushRow[]> {
  const { rows } = await db().query<PushRow>(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions`,
  );
  return rows;
}

export async function remover(endpoint: string): Promise<void> {
  await db().query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
}
```

- [ ] **Step 3: Criar `apps/api/src/routes/push.ts`**

```typescript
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
    await pushDb.salvar(sub.endpoint, sub.keys.p256dh, sub.keys.auth);
    return reply.code(201).send({ ok: true });
  });

  // Dispara uma notificação de teste pra TODAS as inscrições, após `delaySeg`
  // segundos (default 5) — tempo pra bloquear a tela e ver chegar no lock screen.
  // Subscriptions mortas (404/410) são removidas.
  app.post("/api/v1/push/test", async (req, reply) => {
    const corpo = (req.body ?? {}) as { delaySeg?: number };
    const delayMs = Math.max(0, Math.min(60, corpo.delaySeg ?? 5)) * 1000;
    const subs = await pushDb.listarTodas();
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
```

- [ ] **Step 4: Registrar a rota no `apps/api/src/app.ts`**

Adicionar o import no topo e o `app.register` logo após o de health:

```typescript
import { pushRoutes } from "./routes/push.js";
```
```typescript
  app.register(healthRoutes);
  app.register(pushRoutes);
```

- [ ] **Step 5: Escrever o smoke que FALHA — `apps/api/scripts/smoke-push.ts`**

```typescript
// Smoke do pipeline de push (server-side). EXIGE Postgres (hercules_dev) com a
// migration aplicada. Não envia push real (isso é validação manual no iPhone):
// valida vapid-public-key, subscribe (persistência) e o test endpoint agendando.
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import * as pushDb from "../src/db/push.js";

const app = buildApp();
await app.ready();

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

// limpa resíduo de execuções anteriores
await pool!.query("DELETE FROM push_subscriptions WHERE endpoint LIKE 'https://smoke.test/%'");

const vapid = await app.inject({ method: "GET", url: "/api/v1/push/vapid-public-key" });
check("vapid-public-key => 200", vapid.statusCode === 200, vapid.statusCode);
check("vapid-public-key não vazia", typeof vapid.json().key === "string" && vapid.json().key.length > 0);

const fakeSub = {
  endpoint: `https://smoke.test/${crypto.randomUUID()}`,
  keys: { p256dh: "BPexemploChavePublica", auth: "authExemplo" },
};
const sub = await app.inject({ method: "POST", url: "/api/v1/push/subscribe", payload: fakeSub });
check("subscribe => 201", sub.statusCode === 201, sub.statusCode);

const todas = await pushDb.listarTodas();
check("subscription persistida", todas.some((s) => s.endpoint === fakeSub.endpoint));

const ruim = await app.inject({ method: "POST", url: "/api/v1/push/subscribe", payload: { endpoint: "x" } });
check("subscribe inválida => 400", ruim.statusCode === 400, ruim.statusCode);

const teste = await app.inject({ method: "POST", url: "/api/v1/push/test", payload: { delaySeg: 0 } });
check("test => 200 com contagem", teste.statusCode === 200 && typeof teste.json().agendados === "number", teste.statusCode);

// limpeza
await pushDb.remover(fakeSub.endpoint);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
```

- [ ] **Step 6: Rodar o smoke e ver FALHAR (rota ainda não registrada / arquivos faltando)**

Run:
```powershell
corepack pnpm --filter @hercules/api smoke:push
```
Expected: falha (404 em vapid-public-key se o registro do app.ts faltar, ou erro de import). Confirma que sem a implementação o smoke não passa.

- [ ] **Step 7: Rodar o smoke até PASSAR**

Run:
```powershell
corepack pnpm --filter @hercules/api smoke:push
```
Expected: todas as linhas `OK`, `TODOS OS CHECKS PASSARAM`, exit 0.

- [ ] **Step 8: Commit**

```powershell
git add -A
git commit -m "feat(api): endpoints de Web Push (vapid, subscribe, test) com smoke"
```

---

## Task 5: Web PWA esqueleto (instalável, com proxy pra API)

**Files:**
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/index.html`, `apps/web/vite.config.ts`
- Create: `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`, `apps/web/src/sw.ts`, `apps/web/src/services/api.ts`
- Create: `apps/web/public/pwa-192.png`, `apps/web/public/pwa-512.png` (ícones)

- [ ] **Step 1: Criar `apps/web/package.json`**

```json
{
  "name": "@hercules/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@hercules/shared": "workspace:*",
    "@tanstack/react-query": "^5.59.0",
    "react": "^19.2.0",
    "react-dom": "^19.2.0",
    "react-router-dom": "^7.15.0",
    "zustand": "^5.0.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^19.2.0",
    "@types/react-dom": "^19.2.0",
    "@vitejs/plugin-react": "^6.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^6.0.0",
    "vite": "^8.0.0",
    "vite-plugin-pwa": "^1.0.0",
    "workbox-precaching": "^7.0.0"
  }
}
```

- [ ] **Step 2: Criar `apps/web/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2023", "DOM", "DOM.Iterable", "WebWorker"],
    "jsx": "react-jsx",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "noEmit": true,
    "types": ["vite/client", "vite-plugin-pwa/client"]
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Criar `apps/web/index.html`**

```html
<!doctype html>
<html lang="pt-br">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="theme-color" content="#0f172a" />
    <title>Hércules</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 4: Criar `apps/web/vite.config.ts`**

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // SW custom (precisamos tratar o evento `push`) → injectManifest.
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectManifest: { globPatterns: ["**/*.{js,css,html,png,svg}"] },
      // Habilita o SW em dev pra testar push sem buildar.
      devOptions: { enabled: true, type: "module" },
      manifest: {
        name: "Hércules",
        short_name: "Hércules",
        description: "Treino de academia e corrida, com cronômetro de descanso.",
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true, // escuta na LAN (teste no celular)
    proxy: {
      "/api": { target: "http://localhost:3001", changeOrigin: true },
      "/exercicios-media": { target: "http://localhost:3001", changeOrigin: true },
    },
  },
});
```

- [ ] **Step 5: Criar `apps/web/src/index.css`**

```css
@import "tailwindcss";
```

- [ ] **Step 6: Criar `apps/web/src/services/api.ts`**

```typescript
// Cliente HTTP. Em dev o Vite faz proxy de /api -> :3001 (same-origin), então
// usamos paths relativos; VITE_API_URL sobrescreve em prod se a API morar noutra origem.
const BASE = import.meta.env.VITE_API_URL ?? "";

interface RequestOptions {
  method?: string;
  body?: unknown;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(caminho: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let corpo: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    corpo = JSON.stringify(opts.body);
  }
  const res = await fetch(`${BASE}${caminho}`, { method: opts.method ?? "GET", headers, body: corpo });
  if (res.status === 204) return undefined as T;
  const texto = await res.text();
  const data: unknown = texto ? JSON.parse(texto) : undefined;
  if (!res.ok) {
    const msg = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : `Erro ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}
```

- [ ] **Step 7: Criar `apps/web/src/sw.ts` (Service Worker custom)**

```typescript
/// <reference lib="webworker" />
import { precacheAndRoute } from "workbox-precaching";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: unknown[] };

// Precache dos assets do build (injetado pelo vite-plugin-pwa).
precacheAndRoute(self.__WB_MANIFEST);

// Notificação de descanso/teste: o backend manda { title, body } via Web Push.
self.addEventListener("push", (event) => {
  const data = (() => {
    try {
      return event.data?.json() as { title?: string; body?: string };
    } catch {
      return { title: "Hércules", body: event.data?.text() ?? "" };
    }
  })();
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Hércules", {
      body: data.body ?? "",
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/"));
});
```

- [ ] **Step 8: Criar `apps/web/src/App.tsx` (placeholder com os botões de push — preenchidos na Task 6)**

```typescript
import { useState } from "react";
import { ativarNotificacoes, testarNotificacao } from "./features/push/push.ts";

export default function App() {
  const [msg, setMsg] = useState("");

  async function onAtivar() {
    try {
      await ativarNotificacoes();
      setMsg("Notificações ativadas neste aparelho.");
    } catch (e) {
      setMsg(`Falhou: ${(e as Error).message}`);
    }
  }

  async function onTestar() {
    try {
      const r = await testarNotificacao(5);
      setMsg(`Teste agendado (${r.agendados} device(s)) — bloqueie a tela; chega em ~5s.`);
    } catch (e) {
      setMsg(`Falhou: ${(e as Error).message}`);
    }
  }

  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Hércules</h1>
      <p className="text-slate-400 text-sm text-center">Esqueleto v0 — validando o pipeline de notificação.</p>
      <button onClick={onAtivar} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold">
        Ativar notificações
      </button>
      <button onClick={onTestar} className="rounded-lg bg-slate-700 px-5 py-3 font-semibold">
        Testar notificação (5s)
      </button>
      {msg && <p className="text-center text-sm text-amber-300">{msg}</p>}
    </main>
  );
}
```

- [ ] **Step 9: Criar `apps/web/src/main.tsx`**

```typescript
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import App from "./App.tsx";
import "./index.css";

registerSW({ immediate: true });

const queryClient = new QueryClient();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Elemento #root não encontrado");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
```

- [ ] **Step 10: Criar os ícones `apps/web/public/pwa-192.png` e `pwa-512.png`**

Gerar dois PNGs sólidos (placeholder por enquanto; arte real depois). Se tiver ImageMagick:
```powershell
New-Item -ItemType Directory -Force C:\Cerberus\repos\hercules\apps\web\public | Out-Null
magick -size 192x192 xc:#0f172a C:\Cerberus\repos\hercules\apps\web\public\pwa-192.png
magick -size 512x512 xc:#0f172a C:\Cerberus\repos\hercules\apps\web\public\pwa-512.png
```
Se não tiver ImageMagick, copie quaisquer dois PNGs 192x192 e 512x512 pra esses caminhos (o conteúdo visual não importa nesta fatia, só existir pro manifest).

- [ ] **Step 11: Criar o stub de push pra o front compilar — `apps/web/src/features/push/push.ts`** (implementação completa na Task 6)

```typescript
export async function ativarNotificacoes(): Promise<void> {
  throw new Error("não implementado — Task 6");
}
export async function testarNotificacao(_delaySeg: number): Promise<{ agendados: number }> {
  throw new Error("não implementado — Task 6");
}
```

- [ ] **Step 12: Instalar deps, subir o dev e confirmar que carrega + typecheck passa**

Run:
```powershell
corepack pnpm install
corepack pnpm --filter @hercules/web typecheck
corepack pnpm --filter @hercules/web dev
```
Expected: typecheck sem erros; o Vite sobe em `http://localhost:5173`. Abrir no navegador mostra a tela "Hércules" com os dois botões. (Os botões ainda lançam erro ao clicar — Task 6.) Encerre o dev com Ctrl+C.

- [ ] **Step 13: Commit**

```powershell
git add -A
git commit -m "feat(web): esqueleto PWA (Vite + React + tailwind + SW custom)"
```

---

## Task 6: Cliente de push no front (ativar inscrição + testar)

**Files:**
- Modify: `apps/web/src/features/push/push.ts` (implementação real)

- [ ] **Step 1: Implementar `apps/web/src/features/push/push.ts`**

```typescript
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
      applicationServerKey: urlBase64ToUint8Array(key),
    }));

  const json = sub.toJSON() as PushSubscriptionDTO;
  await apiFetch("/api/v1/push/subscribe", {
    method: "POST",
    body: { endpoint: json.endpoint, keys: json.keys },
  });
}

export async function testarNotificacao(delaySeg: number): Promise<{ agendados: number }> {
  return apiFetch<{ agendados: number }>("/api/v1/push/test", { method: "POST", body: { delaySeg } });
}
```

- [ ] **Step 2: Typecheck**

Run:
```powershell
corepack pnpm --filter @hercules/web typecheck
```
Expected: sem erros.

- [ ] **Step 3: Teste local no desktop (Chrome/Edge — não-iOS, só pra validar o fluxo web)**

Suba API e web e teste o caminho feliz num navegador desktop (que suporta push sem instalar):
```powershell
corepack pnpm --filter @hercules/api dev
# noutra aba do terminal:
corepack pnpm --filter @hercules/web dev
```
No Chrome em `http://localhost:5173`: clicar "Ativar notificações" → conceder permissão → mensagem de sucesso. Clicar "Testar notificação (5s)" → em ~5s aparece a notificação do SO. (iOS é validado na Task 7.)
Expected: subscription salva (confirme com `corepack pnpm --filter @hercules/api smoke:push` mostrando 1+ device, ou `psql ... SELECT count(*) FROM push_subscriptions`), e a notificação de teste aparece.

- [ ] **Step 4: Commit**

```powershell
git add -A
git commit -m "feat(web): cliente de push (ativar inscrição + notificação de teste)"
```

---

## Task 7: Deploy na VM + validação manual no iPhone

> A VM Windows (`192.168.1.67`) roda os apps do Angelo como serviços WinSW. Aqui replicamos o padrão do Berim. Esta task termina com o **portão manual**: o push chegando na **tela bloqueada** do iPhone.

**Files:** nenhum no repo (configuração de ambiente na VM).

- [ ] **Step 1: Clonar/copiar o repo pra VM e instalar deps**

Na VM (PowerShell admin), no padrão do Berim (`C:\Cerberus\repos\`):
```powershell
Set-Location C:\Cerberus\repos
git clone <url-do-repo-ou-caminho> hercules   # ou copiar a pasta se ainda não há remoto
Set-Location C:\Cerberus\repos\hercules
corepack pnpm install --frozen-lockfile
```

- [ ] **Step 2: Criar o banco de produção e o `.env` da API na VM**

```powershell
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"
& $psql -U postgres -h localhost -c "CREATE USER hercules WITH PASSWORD '<senha-forte>';"
& $psql -U postgres -h localhost -c "CREATE DATABASE hercules OWNER hercules;"
```
Criar `C:\Cerberus\repos\hercules\apps\api\.env` (NÃO commitar) com:
```env
PORT=3002
NODE_ENV=production
DATABASE_URL=postgres://hercules:<senha-forte>@localhost:5432/hercules
CORS_ORIGIN=*
WEB_DIST_DIR=C:\Cerberus\repos\hercules\apps\web\dist
MEDIA_EXERCICIOS_DIR=
VAPID_PUBLIC_KEY=<mesma chave pública gerada na Task 4>
VAPID_PRIVATE_KEY=<mesma chave privada>
VAPID_SUBJECT=mailto:angeloluizcorrea@gmail.com
```
> Porta **3002** pra não colidir com o Berim (3001) na mesma VM. Confirme que a porta está livre.

- [ ] **Step 3: Migrations + build na VM**

```powershell
Set-Location C:\Cerberus\repos\hercules
corepack pnpm --filter @hercules/api migrate:up
corepack pnpm -r build
```
Expected: migration aplicada; build do shared (typecheck), api (tsup → `apps/api/dist`) e web (vite → `apps/web/dist`) sem erro.

- [ ] **Step 4: Registrar o serviço WinSW `hercules` e subir**

Espelhar o `berim-app` (WinSW em `C:\Tools\WinSW\`). Criar `C:\Tools\WinSW\hercules.xml`:
```xml
<service>
  <id>hercules</id>
  <name>Hercules API</name>
  <description>Hercules - app de treino (Projetos Particulares)</description>
  <executable>node</executable>
  <arguments>C:\Cerberus\repos\hercules\apps\api\dist\server.js</arguments>
  <workingdirectory>C:\Cerberus\repos\hercules\apps\api</workingdirectory>
  <logpath>C:\Cerberus\repos\hercules\apps\api\logs</logpath>
  <log mode="roll-by-size"><sizeThreshold>10240</sizeThreshold><keepFiles>5</keepFiles></log>
  <onfailure action="restart" delay="5 sec"/>
</service>
```
Copiar o `WinSW.exe` pra `C:\Tools\WinSW\hercules.exe`, instalar e iniciar:
```powershell
Copy-Item C:\Tools\WinSW\WinSW.exe C:\Tools\WinSW\hercules.exe
& C:\Tools\WinSW\hercules.exe install
Start-Service hercules
Start-Sleep 2
Invoke-WebRequest http://localhost:3002/health -UseBasicParsing | Select-Object -ExpandProperty Content
```
Expected: `{"status":"ok","service":"hercules-api","db":"up",...}`.

- [ ] **Step 5: Confirmar acesso pela LAN**

Do desktop/celular na mesma rede, abrir `http://192.168.1.67:3002/health`.
Expected: o JSON de health. Se não abrir, liberar a porta 3002 no firewall da VM:
```powershell
New-NetFirewallRule -DisplayName "Hercules 3002" -Direction Inbound -LocalPort 3002 -Protocol TCP -Action Allow
```

- [ ] **Step 6: Instalar o PWA no iPhone**

No iPhone, no **Safari**, abrir `http://192.168.1.67:3002`. Tocar em Compartilhar → **Adicionar à Tela de Início**. Abrir o app pelo ícone na tela inicial (precisa estar instalado pra push funcionar no iOS).

- [ ] **Step 7: Ativar notificações no iPhone**

No app aberto, tocar **"Ativar notificações"** → conceder a permissão.
Expected: mensagem "Notificações ativadas neste aparelho." Confirmar no servidor:
```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U hercules -h localhost -d hercules -c "SELECT count(*) FROM push_subscriptions;"
```
Expected: 1 (ou mais).

- [ ] **Step 8: PORTÃO MANUAL — push na tela bloqueada**

No app, tocar **"Testar notificação (5s)"** e **bloquear a tela do iPhone** imediatamente.
Expected: em ~5s, a notificação "Hércules — Notificação de teste — funcionou!" aparece na **tela bloqueada**, com som/vibração.

Se NÃO chegar, depurar nesta ordem (achados viram nota no HANDOFF):
1. O app foi aberto pelo ícone da tela inicial (não pelo Safari)? Push iOS só funciona no PWA instalado.
2. iOS 16.4+? Versões antigas não têm Web Push pra PWA.
3. Os logs da API mostram erro do web-push? `Get-Content C:\Cerberus\repos\hercules\apps\api\logs\hercules.out.log -Tail 30`.
4. As chaves VAPID do `.env` da VM são EXATAMENTE as mesmas usadas no `subscribe`? Mudar a VAPID invalida as subscriptions existentes (re-ativar).

- [ ] **Step 9: Documentar o deploy**

Criar `C:\Cerberus\Cerberus\03_CLIENTES\PROJETOS_PARTICULARES\PRODUTOS\04_HERCULES\RUNBOOK_DEPLOY.md` espelhando o do Berim (caminhos, serviço `hercules`, porta 3002, comandos de migrate/build/restart, troubleshooting de push). Atualizar o `HANDOFF.md` com o resultado do portão manual.

---

## Self-Review (preenchido pelo autor do plano)

**Cobertura da spec (DESIGN_V1 §2/§5/§6):**
- Stack PWA + Fastify + pg + node-pg-migrate + vite-plugin-pwa → Tasks 1, 2, 5. ✓
- Monorepo `apps/api` + `apps/web` + `packages/shared` → Task 1. ✓
- Pipeline de Web Push (o item de maior risco, validado já na fatia 0) → Tasks 4, 6, 7. ✓
- Offline-first / IndexedDB, rotinas, sessão, descanso durável, corrida, evolução, seed de exercícios → **fora da Fatia 0 de propósito** (fatias 1-6; o `MEDIA_EXERCICIOS_DIR` já fica cabeado no app.ts pra a fatia 1 plugar a mídia).
- Sem auth nesta fatia → coerente com "uso pessoal"; nota deixada pra reavaliar se expor à internet.

**Placeholders:** os stubs em `features/push/push.ts` (Task 5 Step 11) são intencionais e substituídos por código real na Task 6 — não são placeholders pendentes ao fim do plano.

**Consistência de tipos/nomes:** `HealthResponse`/`PushSubscriptionDTO` definidos no shared (Task 1) e usados em health.ts/push.ts/push.ts(web); `buildApp()`, `pingDb()`, `pushDb.salvar/listarTodas/remover`, `apiFetch`, `ativarNotificacoes/testarNotificacao` consistentes entre tasks. Porta API: **3001 em dev, 3002 na VM** (evita colisão com Berim) — diferença sinalizada na Task 7.

**Escopo:** uma fatia coesa que entrega software instalável e testável. As demais fatias do DESIGN §8 ganham planos próprios depois.
