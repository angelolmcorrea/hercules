# Hércules Multiusuário — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar o Hércules de single-user (senha única) em multiusuário com papéis: cada conta vê só seus dados, `angelo` é admin e gerencia usuários.

**Architecture:** Tabelas `usuarios` + `sessoes_auth`; cada tabela de dados ganha `usuario_id` (catálogo de exercícios fica global com `usuario_id NULL`). Auth por token de sessão opaco em tabela (cookie httpOnly), senha com scrypt do `node:crypto`. Toda query de dados passa a escopar por `req.usuario.id`. Migração faz backfill de todos os dados existentes para `angelo`.

**Tech Stack:** Fastify + `pg` + `node-pg-migrate` (SQL), `node:crypto` (scrypt), React + Vite + Zustand, smokes via `tsx` + `node:test`.

**Spec:** `docs/superpowers/specs/2026-06-15-hercules-multiusuario-design.md`

---

## File Structure

**Backend (novos):**
- `apps/api/src/lib/senha.ts` — hash/verificação scrypt (puro).
- `apps/api/src/db/usuarios.ts` — CRUD de usuários + sessões de auth.
- `apps/api/src/routes/usuarios.ts` — endpoints admin de gestão.
- `apps/api/scripts/gerar-hash.ts` — utilitário pra gerar o hash inicial.
- `apps/api/scripts/smoke-auth.ts`, `apps/api/scripts/smoke-usuarios.ts`, `apps/api/scripts/smoke-isolamento.ts`.
- `apps/api/migrations/<ts>_multiusuario.sql`.

**Backend (modificados):**
- `apps/api/src/lib/auth.ts` — resolver sessão → usuário (substitui senha-única).
- `apps/api/src/types.ts` (criar) — augment de `FastifyRequest.usuario`.
- `apps/api/src/app.ts` — hook resolve `req.usuario`; registra `usuariosRoutes`.
- `apps/api/src/routes/auth.ts` — login/logout/check/conta-senha.
- `apps/api/src/db/{rotinas,sessoes,corridas,exercicios,perfil,push}.ts` + rotas correspondentes — escopar por `usuario_id`.
- `packages/shared/src/index.ts` — tipos de usuário/auth.

**Frontend (novos):**
- `apps/web/src/features/auth/auth.api.ts`, `usuarios.api.ts`, `useAuth.ts` (store Zustand).
- `apps/web/src/routes/ContaPage.tsx`, `apps/web/src/routes/UsuariosPage.tsx`.

**Frontend (modificados):**
- `apps/web/src/` — o gate de login (login por usuário+senha); `MaisPage.tsx` (links Conta/Usuários); `App.tsx` (rotas).

---

## Task 1: Hash de senha (scrypt)

**Files:**
- Create: `apps/api/src/lib/senha.ts`
- Test: `apps/api/src/lib/senha.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// apps/api/src/lib/senha.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { hashSenha, verificarSenha } from "./senha.ts";

test("hashSenha gera formato scrypt e verificarSenha confere", () => {
  const h = hashSenha("142536");
  assert.match(h, /^scrypt\$\d+\$\d+\$\d+\$[^$]+\$[^$]+$/);
  assert.equal(verificarSenha("142536", h), true);
  assert.equal(verificarSenha("errada", h), false);
});

test("hashes do mesmo texto diferem (salt aleatório)", () => {
  assert.notEqual(hashSenha("x"), hashSenha("x"));
});

test("verificarSenha rejeita formato inválido sem lançar", () => {
  assert.equal(verificarSenha("x", "lixo"), false);
  assert.equal(verificarSenha("x", ""), false);
});
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `cd apps/api && npx tsx src/lib/senha.test.ts`
Expected: FALHA (módulo `./senha.ts` não existe).

- [ ] **Step 3: Implementar**

```ts
// apps/api/src/lib/senha.ts
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Parâmetros scrypt (128*N*r = 16MB, dentro do maxmem padrão de 32MB).
const N = 16384, r = 8, p = 1, KEYLEN = 32;

export function hashSenha(senha: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(senha, salt, KEYLEN, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verificarSenha(senha: string, armazenado: string): boolean {
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, sN, sr, sp, saltB64, hashB64] = partes;
  const salt = Buffer.from(saltB64!, "base64");
  const esperado = Buffer.from(hashB64!, "base64");
  let calc: Buffer;
  try {
    calc = scryptSync(senha, salt, esperado.length, { N: Number(sN), r: Number(sr), p: Number(sp) });
  } catch {
    return false;
  }
  return calc.length === esperado.length && timingSafeEqual(calc, esperado);
}
```

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `cd apps/api && npx tsx src/lib/senha.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/lib/senha.ts apps/api/src/lib/senha.test.ts
git commit -m "feat(auth): hash de senha com scrypt"
```

---

## Task 2: Migration multiusuário

**Files:**
- Create: `apps/api/scripts/gerar-hash.ts`
- Create: `apps/api/migrations/<timestamp>_multiusuario.sql` (use o timestamp atual em ms; deve ser > `1781492000000`)

- [ ] **Step 1: Criar utilitário de hash**

```ts
// apps/api/scripts/gerar-hash.ts
import { hashSenha } from "../src/lib/senha.ts";
const senha = process.argv[2] ?? "142536";
console.log(hashSenha(senha));
```

- [ ] **Step 2: Gerar o hash inicial do admin**

Run: `cd apps/api && npx tsx scripts/gerar-hash.ts 142536`
Copie a saída (algo como `scrypt$16384$8$1$...$...`) para usar no próximo passo.

- [ ] **Step 3: Escrever a migration** (substitua `<HASH>` pela saída do passo 2)

```sql
-- Up Migration
-- Multiusuário: contas + sessões; cada tabela de dados ganha dono (usuario_id).
-- Backfill: tudo que existe hoje passa a ser do 'angelo' (admin). Catálogo fica global.
CREATE TABLE usuarios (
  id         TEXT PRIMARY KEY,
  usuario    TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  admin      BOOLEAN NOT NULL DEFAULT false,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessoes_auth (
  token      TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em  TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_sessoes_auth_usuario ON sessoes_auth (usuario_id);

INSERT INTO usuarios (id, usuario, senha_hash, admin)
VALUES ('usr-angelo', 'angelo', '<HASH>', true);

-- Tabelas com dono obrigatório: adiciona, backfill -> angelo, NOT NULL + FK.
ALTER TABLE rotinas            ADD COLUMN usuario_id TEXT;
ALTER TABLE sessoes            ADD COLUMN usuario_id TEXT;
ALTER TABLE corridas           ADD COLUMN usuario_id TEXT;
ALTER TABLE push_subscriptions ADD COLUMN usuario_id TEXT;
ALTER TABLE pushes_agendados   ADD COLUMN usuario_id TEXT;
ALTER TABLE perfil             ADD COLUMN usuario_id TEXT;

UPDATE rotinas            SET usuario_id = 'usr-angelo';
UPDATE sessoes            SET usuario_id = 'usr-angelo';
UPDATE corridas           SET usuario_id = 'usr-angelo';
UPDATE push_subscriptions SET usuario_id = 'usr-angelo';
UPDATE pushes_agendados   SET usuario_id = 'usr-angelo';
UPDATE perfil             SET usuario_id = 'usr-angelo';

ALTER TABLE rotinas            ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT rotinas_usuario_fk            FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE sessoes            ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT sessoes_usuario_fk            FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE corridas           ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT corridas_usuario_fk           FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE push_subscriptions ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT push_subs_usuario_fk          FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE pushes_agendados   ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT pushes_usuario_fk             FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;

-- perfil: era linha única id='unico'. Vira uma por usuário.
ALTER TABLE perfil ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT perfil_usuario_fk             FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  ADD CONSTRAINT perfil_usuario_unico UNIQUE (usuario_id);
ALTER TABLE perfil ALTER COLUMN id DROP DEFAULT;

-- exercicios: dono OPCIONAL (NULL = catálogo global). Só os próprios viram do angelo.
ALTER TABLE exercicios ADD COLUMN usuario_id TEXT
  REFERENCES usuarios(id) ON DELETE CASCADE;
UPDATE exercicios SET usuario_id = 'usr-angelo' WHERE origem = 'proprio';

CREATE INDEX ix_rotinas_usuario   ON rotinas (usuario_id);
CREATE INDEX ix_sessoes_usuario   ON sessoes (usuario_id);
CREATE INDEX ix_corridas_usuario  ON corridas (usuario_id);
CREATE INDEX ix_exercicios_usuario ON exercicios (usuario_id);

-- Down Migration
DROP INDEX IF EXISTS ix_exercicios_usuario;
DROP INDEX IF EXISTS ix_corridas_usuario;
DROP INDEX IF EXISTS ix_sessoes_usuario;
DROP INDEX IF EXISTS ix_rotinas_usuario;
ALTER TABLE exercicios DROP COLUMN usuario_id;
ALTER TABLE perfil DROP CONSTRAINT perfil_usuario_unico, DROP CONSTRAINT perfil_usuario_fk, DROP COLUMN usuario_id;
ALTER TABLE pushes_agendados   DROP CONSTRAINT pushes_usuario_fk,    DROP COLUMN usuario_id;
ALTER TABLE push_subscriptions DROP CONSTRAINT push_subs_usuario_fk, DROP COLUMN usuario_id;
ALTER TABLE corridas           DROP CONSTRAINT corridas_usuario_fk,  DROP COLUMN usuario_id;
ALTER TABLE sessoes            DROP CONSTRAINT sessoes_usuario_fk,   DROP COLUMN usuario_id;
ALTER TABLE rotinas            DROP CONSTRAINT rotinas_usuario_fk,   DROP COLUMN usuario_id;
DROP TABLE sessoes_auth;
DROP TABLE usuarios;
```

- [ ] **Step 4: Aplicar no dev e conferir**

Run: `cd apps/api && corepack pnpm migrate:up`
Expected: "Migrations complete!".
Run: `"/c/Program Files/PostgreSQL/18/bin/psql.exe" "$DATABASE_URL_DEV" -c "SELECT (SELECT count(*) FROM usuarios) AS usuarios, (SELECT count(*) FROM rotinas WHERE usuario_id='usr-angelo') AS rotinas_angelo, (SELECT count(*) FROM exercicios WHERE usuario_id IS NULL) AS catalogo_global;"`
Expected: `usuarios=1`, `rotinas_angelo` = total de rotinas existentes, `catalogo_global` ≈ 873.

- [ ] **Step 5: Commit**

```bash
git add apps/api/scripts/gerar-hash.ts apps/api/migrations/*_multiusuario.sql
git commit -m "feat(db): migration multiusuário + backfill p/ angelo"
```

---

## Task 3: Tipos compartilhados

**Files:**
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Adicionar os tipos** (após o bloco de Perfil)

```ts
// --- Usuários / auth (multiusuário) ---
export interface Usuario {
  id: string;
  usuario: string;
  admin: boolean;
  criadoEm: string;
}
export interface UsuarioAtual {
  id: string;
  usuario: string;
  admin: boolean;
}
export interface LoginInput {
  usuario: string;
  senha: string;
}
export interface CriarUsuarioInput {
  usuario: string;
  senha: string;
  admin?: boolean;
}
export interface TrocarSenhaInput {
  senhaAtual: string;
  senhaNova: string;
}
```

- [ ] **Step 2: Typecheck**

Run: `cd packages/shared && npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/index.ts
git commit -m "feat(shared): tipos de usuário e auth"
```

---

## Task 4: Camada de dados de usuários e sessões

**Files:**
- Create: `apps/api/src/db/usuarios.ts`

- [ ] **Step 1: Implementar** (segue o padrão de `db/corridas.ts`: `function db()` a partir de `pool`)

```ts
// apps/api/src/db/usuarios.ts
import type { Usuario } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface UsuarioRow { id: string; usuario: string; senha_hash: string; admin: boolean; criado_em: Date; }
function toUsuario(r: UsuarioRow): Usuario {
  return { id: r.id, usuario: r.usuario, admin: r.admin, criadoEm: r.criado_em.toISOString() };
}

export async function buscarPorUsuario(usuario: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios WHERE usuario = $1`, [usuario]);
  return rows[0] ?? null;
}
export async function buscarPorId(id: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios WHERE id = $1`, [id]);
  return rows[0] ?? null;
}
export async function listar(): Promise<Usuario[]> {
  const { rows } = await db().query<UsuarioRow>(`SELECT id, usuario, senha_hash, admin, criado_em FROM usuarios ORDER BY usuario`);
  return rows.map(toUsuario);
}
export async function criar(id: string, usuario: string, senhaHash: string, admin: boolean): Promise<Usuario> {
  const { rows } = await db().query<UsuarioRow>(
    `INSERT INTO usuarios (id, usuario, senha_hash, admin) VALUES ($1,$2,$3,$4) RETURNING id, usuario, senha_hash, admin, criado_em`,
    [id, usuario, senhaHash, admin],
  );
  return toUsuario(rows[0]!);
}
export async function excluir(id: string): Promise<boolean> {
  const { rowCount } = await db().query(`DELETE FROM usuarios WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}
export async function definirAdmin(id: string, admin: boolean): Promise<boolean> {
  const { rowCount } = await db().query(`UPDATE usuarios SET admin = $2 WHERE id = $1`, [id, admin]);
  return (rowCount ?? 0) > 0;
}
export async function definirSenha(id: string, senhaHash: string): Promise<boolean> {
  const { rowCount } = await db().query(`UPDATE usuarios SET senha_hash = $2 WHERE id = $1`, [id, senhaHash]);
  return (rowCount ?? 0) > 0;
}
export async function contarAdmins(): Promise<number> {
  const { rows } = await db().query<{ n: string }>(`SELECT count(*) AS n FROM usuarios WHERE admin = true`);
  return Number(rows[0]!.n);
}

// --- sessões de auth ---
export async function criarSessao(token: string, usuarioId: string, expiraEm: Date): Promise<void> {
  await db().query(`INSERT INTO sessoes_auth (token, usuario_id, expira_em) VALUES ($1,$2,$3)`, [token, usuarioId, expiraEm]);
}
export async function buscarSessao(token: string): Promise<{ usuarioId: string } | null> {
  const { rows } = await db().query<{ usuario_id: string }>(`SELECT usuario_id FROM sessoes_auth WHERE token = $1 AND expira_em > now()`, [token]);
  return rows[0] ? { usuarioId: rows[0].usuario_id } : null;
}
export async function apagarSessao(token: string): Promise<void> {
  await db().query(`DELETE FROM sessoes_auth WHERE token = $1`, [token]);
}
export async function apagarSessoesDoUsuario(usuarioId: string): Promise<void> {
  await db().query(`DELETE FROM sessoes_auth WHERE usuario_id = $1`, [usuarioId]);
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/api && npm run typecheck`
Expected: sem erros (a checagem completa de uso vem nas próximas tasks).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/db/usuarios.ts
git commit -m "feat(db): usuarios + sessoes_auth"
```

---

## Task 5: Núcleo de auth (resolver sessão → req.usuario)

**Files:**
- Create: `apps/api/src/types.ts`
- Rewrite: `apps/api/src/lib/auth.ts`
- Modify: `apps/api/src/app.ts`

- [ ] **Step 1: Augment do tipo do request**

```ts
// apps/api/src/types.ts
import "fastify";
import type { UsuarioAtual } from "@hercules/shared";
declare module "fastify" {
  interface FastifyRequest {
    usuario?: UsuarioAtual;
  }
}
```

- [ ] **Step 2: Reescrever `lib/auth.ts`** (remove a senha-única; mantém `clientIp`)

```ts
// apps/api/src/lib/auth.ts
import { randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { UsuarioAtual } from "@hercules/shared";
import { isProd } from "../config.js";
import * as usuariosDb from "../db/usuarios.js";

export const COOKIE_NOME = "hercules_sessao";
const TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 dias

export function gerarToken(): string {
  return randomBytes(32).toString("base64url");
}
export function expiraEm(): Date {
  return new Date(Date.now() + TTL_MS);
}
export function cookieSessao(token: string): string {
  const p = [`${COOKIE_NOME}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.floor(TTL_MS / 1000)}`];
  if (isProd) p.push("Secure");
  return p.join("; ");
}
export function cookieLimpo(): string {
  const p = [`${COOKIE_NOME}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isProd) p.push("Secure");
  return p.join("; ");
}
export function lerCookie(header: string | undefined, nome: string): string | null {
  if (!header) return null;
  for (const par of header.split(";")) {
    const i = par.indexOf("=");
    if (i !== -1 && par.slice(0, i).trim() === nome) return par.slice(i + 1).trim();
  }
  return null;
}

// Resolve o usuário logado a partir do cookie de sessão (ou null).
export async function resolverUsuario(req: FastifyRequest): Promise<UsuarioAtual | null> {
  const token = lerCookie(req.headers.cookie, COOKIE_NOME);
  if (!token) return null;
  const sessao = await usuariosDb.buscarSessao(token);
  if (!sessao) return null;
  const u = await usuariosDb.buscarPorId(sessao.usuarioId);
  if (!u) return null;
  return { id: u.id, usuario: u.usuario, admin: u.admin };
}

export function clientIp(req: FastifyRequest): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    const partes = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (partes.length > 0) return partes[partes.length - 1]!;
  }
  return req.ip;
}
```

- [ ] **Step 3: Atualizar o hook em `app.ts`** — importar `./types.js` e trocar o hook de auth

Substituir o bloco do hook `onRequest` atual por:

```ts
import "./types.js";
import { resolverUsuario } from "./lib/auth.js";
// ... e o hook:
app.addHook("onRequest", async (req, reply) => {
  if (req.method === "OPTIONS") return;
  const url = req.url.split("?")[0]!;
  const aberto = !url.startsWith("/api/") || url === "/api/v1/login" || url === "/api/v1/auth/check";
  const usuario = await resolverUsuario(req);
  if (usuario) req.usuario = usuario;
  if (aberto) return;
  if (!usuario) return reply.code(401).send({ error: "não autenticado" });
});
```

Adicionar `import { usuariosRoutes } from "./routes/usuarios.js";` e `app.register(usuariosRoutes);` junto dos outros registros (a rota é criada na Task 7; registre já para evitar segundo commit no app.ts, mas só após a Task 7 estar escrita — ordem de execução: faça este import/register quando chegar na Task 7).

- [ ] **Step 4: Typecheck**

Run: `cd apps/api && npm run typecheck`
Expected: erros apenas em `routes/auth.ts` (ainda usa a API antiga) — corrigidos na Task 6. Se quiser typecheck limpo agora, faça as Tasks 6 e 7 antes de rodar.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/types.ts apps/api/src/lib/auth.ts apps/api/src/app.ts
git commit -m "feat(auth): resolver sessão por usuário no hook global"
```

---

## Task 6: Rotas de auth (login/logout/check/trocar senha)

**Files:**
- Rewrite: `apps/api/src/routes/auth.ts`
- Create: `apps/api/scripts/smoke-auth.ts`

- [ ] **Step 1: Reescrever `routes/auth.ts`**

```ts
// apps/api/src/routes/auth.ts
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { LoginInput, TrocarSenhaInput } from "@hercules/shared";
import { clientIp, cookieLimpo, cookieSessao, COOKIE_NOME, expiraEm, gerarToken, lerCookie } from "../lib/auth.js";
import { hashSenha, verificarSenha } from "../lib/senha.js";
import { checarLimite, registrarFalha, registrarSucesso } from "../lib/rate-limit.js";
import * as usuariosDb from "../db/usuarios.js";

void randomUUID; // (mantém import estável caso precise; remova se não usar)

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as Partial<LoginInput>;
    const ip = clientIp(req);
    const agora = Date.now();
    const lim = checarLimite(ip, agora);
    if (!lim.permitido) {
      reply.header("retry-after", String(lim.esperaSeg ?? 60));
      return reply.code(429).send({ error: "muitas tentativas; tente novamente em alguns minutos" });
    }
    const u = body.usuario ? await usuariosDb.buscarPorUsuario(body.usuario) : null;
    if (!u || !body.senha || !verificarSenha(body.senha, u.senha_hash)) {
      registrarFalha(ip, agora);
      return reply.code(401).send({ error: "usuário ou senha incorretos" });
    }
    registrarSucesso(ip);
    const token = gerarToken();
    await usuariosDb.criarSessao(token, u.id, expiraEm());
    reply.header("set-cookie", cookieSessao(token));
    return reply.code(204).send();
  });

  app.post("/api/v1/logout", async (req, reply) => {
    const token = lerCookie(req.headers.cookie, COOKIE_NOME);
    if (token) await usuariosDb.apagarSessao(token);
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  });

  app.get("/api/v1/auth/check", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    return { usuario: req.usuario.usuario, admin: req.usuario.admin };
  });

  app.post("/api/v1/conta/senha", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    const body = (req.body ?? {}) as Partial<TrocarSenhaInput>;
    const u = await usuariosDb.buscarPorId(req.usuario.id);
    if (!u || !body.senhaAtual || !verificarSenha(body.senhaAtual, u.senha_hash)) {
      return reply.code(401).send({ error: "senha atual incorreta" });
    }
    if (!body.senhaNova || body.senhaNova.length < 4) {
      return reply.code(422).send({ error: "senha nova muito curta (mín. 4)" });
    }
    await usuariosDb.definirSenha(u.id, hashSenha(body.senhaNova));
    await usuariosDb.apagarSessoesDoUsuario(u.id); // derruba outras sessões
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  });
}
```

> Nota: remova a linha `void randomUUID;` e o import de `randomUUID` se o lint reclamar de não-uso — `gerarToken` já cobre a geração.

- [ ] **Step 2: Escrever o smoke**

```ts
// apps/api/scripts/smoke-auth.ts
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }

const semCookie = await app.inject({ method: "GET", url: "/api/v1/auth/check" });
check("check sem cookie => 401", semCookie.statusCode === 401, semCookie.statusCode);

const ruim = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "errada" } });
check("login senha errada => 401", ruim.statusCode === 401, ruim.statusCode);

const ok = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
check("login angelo => 204", ok.statusCode === 204, ok.statusCode);
const cookie = String(ok.headers["set-cookie"]).split(";")[0];

const check2 = await app.inject({ method: "GET", url: "/api/v1/auth/check", headers: { cookie } });
check("check com cookie => admin", check2.statusCode === 200 && (check2.json() as { admin: boolean }).admin === true);

const protegido = await app.inject({ method: "GET", url: "/api/v1/rotinas", headers: { cookie } });
check("rota protegida com cookie => 200", protegido.statusCode === 200, protegido.statusCode);
const semAuth = await app.inject({ method: "GET", url: "/api/v1/rotinas" });
check("rota protegida sem cookie => 401", semAuth.statusCode === 401, semAuth.statusCode);

const logout = await app.inject({ method: "POST", url: "/api/v1/logout", headers: { cookie } });
check("logout => 204", logout.statusCode === 204, logout.statusCode);
const depois = await app.inject({ method: "GET", url: "/api/v1/auth/check", headers: { cookie } });
check("após logout, cookie inválido => 401", depois.statusCode === 401, depois.statusCode);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
```

Adicione ao `apps/api/package.json` scripts: `"smoke:auth": "tsx scripts/smoke-auth.ts"`.

- [ ] **Step 3: Rodar o smoke**

Run: `cd apps/api && npm run smoke:auth`
Expected: TODOS OS CHECKS PASSARAM.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/routes/auth.ts apps/api/scripts/smoke-auth.ts apps/api/package.json
git commit -m "feat(auth): login/logout/check/trocar-senha por usuário"
```

---

## Task 7: Rotas admin de gestão de usuários

**Files:**
- Create: `apps/api/src/routes/usuarios.ts`
- Modify: `apps/api/src/app.ts` (registrar — ver Task 5 Step 3)
- Create: `apps/api/scripts/smoke-usuarios.ts`

- [ ] **Step 1: Implementar as rotas**

```ts
// apps/api/src/routes/usuarios.ts
import { ulid } from "ulid";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CriarUsuarioInput } from "@hercules/shared";
import { hashSenha } from "../lib/senha.js";
import * as usuariosDb from "../db/usuarios.js";

const RE_USUARIO = /^[a-z0-9._-]{2,32}$/;

function exigeAdmin(req: FastifyRequest, reply: FastifyReply): boolean {
  if (!req.usuario?.admin) { reply.code(403).send({ error: "apenas admin" }); return false; }
  return true;
}

export async function usuariosRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/usuarios", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    return usuariosDb.listar();
  });

  app.post("/api/v1/usuarios", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const body = (req.body ?? {}) as Partial<CriarUsuarioInput>;
    const usuario = (body.usuario ?? "").toLowerCase().trim();
    if (!RE_USUARIO.test(usuario)) return reply.code(422).send({ error: "usuário inválido (a-z, 0-9, . _ -, 2–32)" });
    if (!body.senha || body.senha.length < 4) return reply.code(422).send({ error: "senha muito curta (mín. 4)" });
    if (await usuariosDb.buscarPorUsuario(usuario)) return reply.code(409).send({ error: "usuário já existe" });
    const u = await usuariosDb.criar(ulid(), usuario, hashSenha(body.senha), body.admin === true);
    return reply.code(201).send(u);
  });

  app.delete("/api/v1/usuarios/:id", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    if (id === req.usuario!.id) return reply.code(422).send({ error: "não dá pra excluir a si mesmo" });
    const alvo = await usuariosDb.buscarPorId(id);
    if (!alvo) return reply.code(404).send({ error: "usuário não encontrado" });
    if (alvo.admin && (await usuariosDb.contarAdmins()) <= 1) return reply.code(422).send({ error: "não dá pra excluir o último admin" });
    await usuariosDb.excluir(id);
    return reply.code(204).send();
  });

  app.post("/api/v1/usuarios/:id/senha", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { senhaNova?: string };
    if (!body.senhaNova || body.senhaNova.length < 4) return reply.code(422).send({ error: "senha muito curta (mín. 4)" });
    if (!(await usuariosDb.definirSenha(id, hashSenha(body.senhaNova)))) return reply.code(404).send({ error: "usuário não encontrado" });
    await usuariosDb.apagarSessoesDoUsuario(id);
    return reply.code(204).send();
  });

  app.patch("/api/v1/usuarios/:id", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { admin?: boolean };
    if (typeof body.admin !== "boolean") return reply.code(422).send({ error: "admin (bool) obrigatório" });
    const alvo = await usuariosDb.buscarPorId(id);
    if (!alvo) return reply.code(404).send({ error: "usuário não encontrado" });
    if (alvo.admin && !body.admin && (await usuariosDb.contarAdmins()) <= 1) return reply.code(422).send({ error: "não dá pra rebaixar o último admin" });
    await usuariosDb.definirAdmin(id, body.admin);
    return reply.code(204).send();
  });
}
```

- [ ] **Step 2: Registrar no app.ts** (se ainda não fez na Task 5): `import { usuariosRoutes } from "./routes/usuarios.js";` e `app.register(usuariosRoutes);`

- [ ] **Step 3: Escrever o smoke**

```ts
// apps/api/scripts/smoke-usuarios.ts
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }
async function login(usuario: string, senha: string): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario, senha } });
  return String(r.headers["set-cookie"]).split(";")[0]!;
}
const t = Date.now();
const nome = `teste_${t}`;
const adm = await login("angelo", "142536");

const semAdmin = await app.inject({ method: "GET", url: "/api/v1/usuarios" });
check("listar sem auth => 401", semAdmin.statusCode === 401, semAdmin.statusCode);

const criar = await app.inject({ method: "POST", url: "/api/v1/usuarios", headers: { cookie: adm }, payload: { usuario: nome, senha: "1234" } });
check("admin cria usuário => 201", criar.statusCode === 201, criar.statusCode);
const novoId = (criar.json() as { id: string }).id;

const logaNovo = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: nome, senha: "1234" } });
check("novo usuário loga", logaNovo.statusCode === 204, logaNovo.statusCode);
const cookieNovo = String(logaNovo.headers["set-cookie"]).split(";")[0]!;

const naoAdmin = await app.inject({ method: "GET", url: "/api/v1/usuarios", headers: { cookie: cookieNovo } });
check("usuário comum não lista usuários => 403", naoAdmin.statusCode === 403, naoAdmin.statusCode);

const autoDel = await app.inject({ method: "DELETE", url: `/api/v1/usuarios/usr-angelo`, headers: { cookie: adm } });
check("admin não exclui a si mesmo => 422", autoDel.statusCode === 422, autoDel.statusCode);

const del = await app.inject({ method: "DELETE", url: `/api/v1/usuarios/${novoId}`, headers: { cookie: adm } });
check("admin exclui o usuário => 204", del.statusCode === 204, del.statusCode);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
```

Adicione ao `package.json`: `"smoke:usuarios": "tsx scripts/smoke-usuarios.ts"`.

- [ ] **Step 4: Rodar**

Run: `cd apps/api && npm run smoke:usuarios`
Expected: TODOS OS CHECKS PASSARAM.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/usuarios.ts apps/api/src/app.ts apps/api/scripts/smoke-usuarios.ts apps/api/package.json
git commit -m "feat(usuarios): gestão admin (criar/excluir/reset/promover)"
```

---

## Task 8: Isolamento por usuário (transversal)

Cada domínio passa a escopar por `req.usuario.id`. **Padrão a aplicar** (exemplo concreto com rotinas):

- Na função `db`, adicionar parâmetro `usuarioId` e filtrar:
  - Listagem: `... WHERE usuario_id = $N`.
  - Criação: incluir `usuario_id` no `INSERT`.
  - Acesso/edição/exclusão por `:id`: incluir `AND usuario_id = $N` no `WHERE` (recurso de outro dono → `rowCount 0` → rota responde 404).
  - Recursos filhos (`rotina_exercicios`, `series_registradas`, `corrida_pontos`): validar via join ao pai (`... WHERE pai.id = $X AND pai.usuario_id = $u`).
- Na rota, passar `req.usuario!.id` para a função db.

**Exemplo — `db/rotinas.ts` `listar`:**
```ts
// antes
export async function listar(): Promise<Rotina[]> {
  const { rows } = await db().query<RotinaRow>(`SELECT ${COLS} FROM rotinas WHERE deleted_at IS NULL ORDER BY posicao, criado_em`);
  return rows.map(toRotina);
}
// depois
export async function listar(usuarioId: string): Promise<Rotina[]> {
  const { rows } = await db().query<RotinaRow>(`SELECT ${COLS} FROM rotinas WHERE usuario_id = $1 AND deleted_at IS NULL ORDER BY posicao, criado_em`, [usuarioId]);
  return rows.map(toRotina);
}
```
E na rota: `rotinasDb.listar(req.usuario!.id)`.

- [ ] **Step 1: Rotinas** — escopar `db/rotinas.ts` (listar, criar, buscarComExercicios, atualizar, softDelete, adicionar/atualizar/removerExercicio via dono da rotina) e `routes/rotinas.ts`. `INSERT` de rotina inclui `usuario_id`.

- [ ] **Step 2: Sessões** — `db/sessoes.ts` (iniciarOuRetomar, buscarAtiva, buscar, listarConcluidas, criarConcluida, historicoExercicio, e as escritas por `:id` validando dono via `sessoes.usuario_id`) e `routes/sessoes.ts`. `ultimaVezVarios`/`sincronizarPesoAlvo` escopam ao usuário. `INSERT` de sessão inclui `usuario_id`.

- [ ] **Step 3: Corridas** — `db/corridas.ts` (iniciar, buscarAtiva, buscar, concluir, listar, remover, descartar — todas filtram `usuario_id`; `INSERT` inclui dono) e `routes/corridas.ts`.

- [ ] **Step 4: Exercícios** — `db/exercicios.ts`: listar/buscar retornam `WHERE usuario_id = $u OR usuario_id IS NULL` (próprios + catálogo); criar próprio grava `usuario_id = $u`; editar/excluir próprio exige `usuario_id = $u` (nunca toca `NULL`/catálogo). `routes/exercicios.ts` passa `req.usuario!.id`.

- [ ] **Step 5: Perfil e Push** — `db/perfil.ts`: buscar/salvar pela linha `usuario_id = $u` (upsert por `usuario_id`). `db/push.ts`: subscriptions e pushes agendados por `usuario_id` (upsert de subscription inclui dono; ao agendar/varrer, escopar ao usuário). Rotas passam `req.usuario!.id`.

- [ ] **Step 6: Smoke de isolamento (crítico)**

```ts
// apps/api/scripts/smoke-isolamento.ts
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { ulid } from "ulid";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }
async function login(u: string, s: string) { const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: u, senha: s } }); return String(r.headers["set-cookie"]).split(";")[0]!; }

const t = Date.now();
const admin = await login("angelo", "142536");
// cria usuário B
await app.inject({ method: "POST", url: "/api/v1/usuarios", headers: { cookie: admin }, payload: { usuario: `iso_${t}`, senha: "1234" } });
const b = await login(`iso_${t}`, "1234");

// A (angelo) cria uma rotina
const rid = ulid();
await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie: admin }, payload: { id: rid, nome: "Privada do A" } });

// B não vê a rotina de A na listagem
const listaB = (await app.inject({ method: "GET", url: "/api/v1/rotinas", headers: { cookie: b } })).json() as Array<{ id: string }>;
check("B não vê rotina de A na lista", !listaB.some((r) => r.id === rid));
// B não acessa a rotina de A por id => 404
const getB = await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie: b } });
check("B não acessa rotina de A por id => 404", getB.statusCode === 404, getB.statusCode);
// ambos veem o catálogo
const exA = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie: admin } })).json() as unknown[];
const exB = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie: b } })).json() as unknown[];
check("catálogo visível aos dois", exA.length > 0 && exB.length > 0 && exA.length === exB.length, `${exA.length}/${exB.length}`);

// limpeza
await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rid}`, headers: { cookie: admin } });
await pool!.query("DELETE FROM usuarios WHERE usuario = $1", [`iso_${t}`]);
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
```

Adicione `"smoke:isolamento": "tsx scripts/smoke-isolamento.ts"`.

- [ ] **Step 7: Adaptar smokes existentes** — `smoke-sessao.ts`, `smoke-corrida.ts`, `smoke-rotinas.ts`, `smoke-exercicios.ts`, `smoke-perfil.ts`, `smoke-descanso.ts` passam a logar como `angelo` e enviar o cookie em todas as chamadas (adicionar um helper `login()` e `headers: { cookie }`).

- [ ] **Step 8: Rodar tudo**

Run: `cd apps/api && npm run typecheck && for s in auth usuarios isolamento sessao corrida rotinas exercicios perfil; do npm run smoke:$s || break; done`
Expected: typecheck limpo; todos os smokes "TODOS OS CHECKS PASSARAM".

- [ ] **Step 9: Commit**

```bash
git add apps/api/src apps/api/scripts apps/api/package.json
git commit -m "feat(api): isolamento de dados por usuário + smokes"
```

---

## Task 9: Frontend — login, conta e estado de usuário

**Files:**
- Create: `apps/web/src/features/auth/auth.api.ts`, `apps/web/src/features/auth/useAuth.ts`, `apps/web/src/routes/ContaPage.tsx`
- Modify: o componente de gate de login atual; `App.tsx`; `MaisPage.tsx`

- [ ] **Step 1: API de auth**

```ts
// apps/web/src/features/auth/auth.api.ts
import type { UsuarioAtual } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";
export const login = (usuario: string, senha: string): Promise<void> =>
  apiFetch("/api/v1/login", { method: "POST", body: { usuario, senha } });
export const logout = (): Promise<void> => apiFetch("/api/v1/logout", { method: "POST" });
export const trocarSenha = (senhaAtual: string, senhaNova: string): Promise<void> =>
  apiFetch("/api/v1/conta/senha", { method: "POST", body: { senhaAtual, senhaNova } });
export const checarAuth = async (): Promise<Pick<UsuarioAtual, "usuario" | "admin"> | null> => {
  try { return await apiFetch("/api/v1/auth/check"); } catch { return null; }
};
```

- [ ] **Step 2: Store de usuário (Zustand)**

```ts
// apps/web/src/features/auth/useAuth.ts
import { create } from "zustand";
import { checarAuth } from "./auth.api.ts";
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
    const r = await checarAuth();
    set({ usuario: r?.usuario ?? null, admin: r?.admin ?? false, carregando: false });
  },
  setLogado: (usuario, admin) => set({ usuario, admin }),
  limpar: () => set({ usuario: null, admin: false }),
}));
```

- [ ] **Step 3: Gate de login** — localize o componente que hoje pede a senha única (provável `LoginGate`/equivalente, importado no `main.tsx`/`App`). Substituir o formulário "só senha" por **usuário + senha**, chamando `login(usuario, senha)` e, no sucesso, `useAuth.getState().setLogado(...)` (ou re-`carregar()`). No boot do app, chamar `useAuth().carregar()`; enquanto `carregando`, splash; se `usuario === null`, mostra o login; senão, o app.

  (Leia o componente atual antes de editar e mantenha o estilo/markup existente — só troca o campo e a chamada de API.)

- [ ] **Step 4: Tela "Minha conta"**

```tsx
// apps/web/src/routes/ContaPage.tsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { trocarSenha, logout } from "../features/auth/auth.api.ts";
import { useAuth } from "../features/auth/useAuth.ts";
import { tela, card, input, rotulo, btnPrimario, tituloPagina } from "../lib/ui.ts";
import { Link } from "react-router-dom";

export function ContaPage() {
  const nav = useNavigate();
  const limpar = useAuth((s) => s.limpar);
  const usuario = useAuth((s) => s.usuario);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [msg, setMsg] = useState("");

  async function salvar() {
    setMsg("");
    try { await trocarSenha(atual, nova); setMsg("Senha alterada."); setAtual(""); setNova(""); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function sair() { await logout().catch(() => {}); limpar(); nav("/", { replace: true }); location.reload(); }

  return (
    <main className={tela}>
      <header className="px-5 pt-10">
        <Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link>
        <h1 className={`${tituloPagina} mt-1`}>Minha conta</h1>
        <p className="mt-1 text-sm text-neutral-400">Logado como <span className="text-acento">{usuario}</span></p>
      </header>
      <section className="px-5 pt-6">
        <div className={`${card} flex flex-col gap-3 p-5`}>
          <label className="block"><span className={rotulo}>Senha atual</span>
            <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} className={`${input} mt-1`} /></label>
          <label className="block"><span className={rotulo}>Nova senha</span>
            <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} className={`${input} mt-1`} /></label>
          <button type="button" onClick={() => void salvar()} className={btnPrimario}>Trocar senha</button>
          {msg && <p className="text-sm text-amber-300">{msg}</p>}
        </div>
        <button type="button" onClick={() => void sair()} className="mt-4 w-full rounded-full border border-red-900 bg-neutral-900 py-4 font-semibold text-red-300">Sair</button>
      </section>
    </main>
  );
}
```

- [ ] **Step 5: Rota + link em Mais** — `App.tsx`: `<Route path="/conta" element={<ContaPage />} />`. `MaisPage.tsx`: adicionar link "Minha conta" → `/conta` (padrão do link de Medidas).

- [ ] **Step 6: Verificar no app rodando**

Run: `cd apps/web && corepack pnpm build` (e `npm run typecheck`)
Expected: build e typecheck limpos. (Verificação visual do login fica pro deploy/iPhone.)

- [ ] **Step 7: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): login por usuário, estado de auth e tela de conta"
```

---

## Task 10: Frontend — gestão de usuários (admin)

**Files:**
- Create: `apps/web/src/features/auth/usuarios.api.ts`, `apps/web/src/routes/UsuariosPage.tsx`
- Modify: `App.tsx`, `MaisPage.tsx`

- [ ] **Step 1: API admin**

```ts
// apps/web/src/features/auth/usuarios.api.ts
import type { Usuario } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";
export const listarUsuarios = (): Promise<Usuario[]> => apiFetch("/api/v1/usuarios");
export const criarUsuario = (usuario: string, senha: string, admin: boolean): Promise<Usuario> =>
  apiFetch("/api/v1/usuarios", { method: "POST", body: { usuario, senha, admin } });
export const excluirUsuario = (id: string): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}`, { method: "DELETE" });
export const resetarSenha = (id: string, senhaNova: string): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}/senha`, { method: "POST", body: { senhaNova } });
export const definirAdmin = (id: string, admin: boolean): Promise<void> => apiFetch(`/api/v1/usuarios/${encodeURIComponent(id)}`, { method: "PATCH", body: { admin } });
```

- [ ] **Step 2: Tela de usuários** — `UsuariosPage.tsx`: `useQuery(["usuarios"], listarUsuarios)`; formulário criar (usuario+senha+checkbox admin); lista com, por item: badge admin, botões Excluir / Resetar senha (prompt) / Promover-Rebaixar. Mutations invalidam `["usuarios"]`. Erros (422/409) exibidos. Reusar `tela/card/cardClicavel/input/btnPrimario`. Padrão de confirmação: `window.confirm`.

```tsx
// apps/web/src/routes/UsuariosPage.tsx
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listarUsuarios, criarUsuario, excluirUsuario, resetarSenha, definirAdmin } from "../features/auth/usuarios.api.ts";
import { tela, card, cardClicavel, input, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function UsuariosPage() {
  const qc = useQueryClient();
  const { data: usuarios } = useQuery({ queryKey: ["usuarios"], queryFn: listarUsuarios });
  const [nome, setNome] = useState(""); const [senha, setSenha] = useState(""); const [admin, setAdmin] = useState(false);
  const [erro, setErro] = useState("");
  const inval = () => qc.invalidateQueries({ queryKey: ["usuarios"] });
  const criar = useMutation({ mutationFn: () => criarUsuario(nome.toLowerCase().trim(), senha, admin),
    onSuccess: () => { setNome(""); setSenha(""); setAdmin(false); setErro(""); void inval(); },
    onError: (e) => setErro((e as Error).message) });
  const excluir = useMutation({ mutationFn: (id: string) => excluirUsuario(id), onSuccess: inval, onError: (e) => setErro((e as Error).message) });
  const promover = useMutation({ mutationFn: (p: { id: string; admin: boolean }) => definirAdmin(p.id, p.admin), onSuccess: inval, onError: (e) => setErro((e as Error).message) });

  return (
    <main className={tela}>
      <header className="px-5 pt-10"><Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link><h1 className={`${tituloPagina} mt-1`}>Usuários</h1></header>
      <section className="px-5 pt-6">
        <div className={`${card} flex flex-col gap-3 p-5`}>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="usuário" className={input} />
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="senha" className={input} />
          <label className="flex items-center gap-2 text-sm text-neutral-300"><input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> admin</label>
          <button type="button" onClick={() => criar.mutate()} disabled={criar.isPending} className={btnPrimario}>Cadastrar</button>
          {erro && <p className="text-sm text-amber-300">{erro}</p>}
        </div>
      </section>
      <section className="px-5 pt-4">
        <ul className="flex flex-col gap-2">
          {usuarios?.map((u) => (
            <li key={u.id} className={`${card} flex items-center justify-between p-4`}>
              <span className="font-semibold">{u.usuario}{u.admin && <span className="ml-2 text-xs text-acento">admin</span>}</span>
              <span className="flex gap-2 text-sm">
                <button type="button" onClick={() => { const s = window.prompt("Nova senha"); if (s) void resetarSenha(u.id, s).catch((e) => setErro((e as Error).message)); }} className="text-neutral-400">reset</button>
                <button type="button" onClick={() => promover.mutate({ id: u.id, admin: !u.admin })} className="text-neutral-400">{u.admin ? "rebaixar" : "promover"}</button>
                <button type="button" onClick={() => { if (window.confirm(`Excluir ${u.usuario} e todos os dados dele?`)) excluir.mutate(u.id); }} className="text-red-300">excluir</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
```

- [ ] **Step 3: Rota + link admin em Mais** — `App.tsx`: `<Route path="/usuarios" element={<UsuariosPage />} />`. `MaisPage.tsx`: mostrar o link "Usuários" → `/usuarios` **somente** se `useAuth((s) => s.admin)`.

- [ ] **Step 4: Build + typecheck**

Run: `cd apps/web && npm run typecheck && corepack pnpm build`
Expected: limpos.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): gestão de usuários (admin)"
```

---

## Task 11: Validação final e deploy

- [ ] **Step 1: Build completo + bundle de produção** (lição da Fatia 5)

Run: `cd <repo> && corepack pnpm -r build`
Run: `cd apps/api && node dist/server.js` (sobe? responde `/health`? então `Ctrl-C`). Confirme que NÃO há `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 2: Suíte de smokes local**

Run: `cd apps/api && for s in auth usuarios isolamento sessao corrida rotinas exercicios perfil descanso; do npm run smoke:$s || break; done`
Expected: todos "TODOS OS CHECKS PASSARAM".

- [ ] **Step 3: Backup do Postgres da VM antes da migration** (migração destrutiva)

Conforme `04_HERCULES/RUNBOOK_DEPLOY.md` (seção Backup): `pg_dump` do database `hercules` na VM antes de deployar.

- [ ] **Step 4: Deploy** — `& "$env:TEMP\deploy-hercules-host.ps1"` (faz pull → install → `migrate:up` → build → restart → health). Conferir `HEALTH OK`.

- [ ] **Step 5: Verificar em produção** — `https://hercules.correainfo.com.br`: login `angelo` / `142536`; dados antigos presentes (são do angelo); criar um usuário de teste, logar nele, confirmar que não vê os dados do angelo; excluir o usuário de teste.

- [ ] **Step 6: Atualizar HANDOFF + pedidos + registrar `APP_SENHA` aposentada**

---

## Self-review (feito)

- **Cobertura da spec:** §2 modelo → Tasks 2/3/4; §3 migração → Task 2; §4 auth → Tasks 1/5/6; §5 isolamento → Task 8; §6 endpoints → Tasks 6/7; §7 senha inicial → Task 2; §8 frontend → Tasks 9/10; §9 testes → smokes em cada task + Task 11; §10 riscos (backup, bundle, lockout) → Task 11.
- **Nomes consistentes:** `COOKIE_NOME=hercules_sessao`, `resolverUsuario`, `req.usuario`, `usr-angelo`, scripts `smoke:auth|usuarios|isolamento` — usados igual em todas as tasks.
- **Sem placeholders de código:** funções-núcleo têm código completo; tarefas transversais (Task 8) trazem o padrão concreto + exemplo real + lista exata de arquivos/funções a alterar (o executor lê o arquivo e aplica o mesmo padrão).
