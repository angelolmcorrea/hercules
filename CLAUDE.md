# CLAUDE.md — hercules

App de treino **Hércules** (interno), PWA. No ar via Caddy/HTTPS na VM.

## Stack

Monorepo **pnpm** (`apps/*`, `packages/*`).
- `apps/api` — **Fastify** + `pg` (PostgreSQL) + **Web Push**. Pacote `@hercules/api`.
- `apps/web` — **React + Vite + TS**, PWA. Pacote `@hercules/web`.
- `packages/*` — código compartilhado.

## Comandos (na raiz)

`pnpm` **fora do PATH** — use `corepack pnpm ...` (ou `npx tsx` pra scripts TS soltos).
- `pnpm dev` (paralelo) · `pnpm dev:api` · `pnpm dev:web` · `pnpm build` · `pnpm typecheck`
- Migrations (**node-pg-migrate**): `pnpm migrate:up` · `pnpm migrate:create`

## Específico deste projeto

- **Banco de dev local:** `hercules_dev` (com seed; usuário `angelo`).
- **Gotcha de DNS:** o domínio usa **A record estático na GoDaddy**. Se o IP da VM muda, o domínio cai — ver RUNBOOK antes de mexer em infra.
- **Deploy:** na VM via `scripts/deploy.ps1` (pull de origin por **SSH deploy key** → build → restart `hercules` → health 3002). Do host, dirigir por `vmrun runProgramInGuest ... powershell -File`. Detalhe e segredos: RUNBOOK_DEPLOY no vault.

## Como agir (vale pra este repo)

Comunicação em **português**. **Propor antes de criar**; esperar "sim". **Bugfix não vira refactor.** Análise sem otimismo. **Sem emojis** em código. Confirmar antes de deploy/ação destrutiva.

Contexto e decisões no vault: `Cerberus/02_CLIENTES/PROJETOS_PARTICULARES/PRODUTOS/04_HERCULES/` (README, RUNBOOK_DEPLOY).
