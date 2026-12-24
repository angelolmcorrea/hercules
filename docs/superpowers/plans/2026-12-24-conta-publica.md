# Conta pública (etapa 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** qualquer pessoa cria conta no app Android por e-mail ou Google, começa com uma ficha sugerida, recupera a senha e apaga a conta sozinha.

**Architecture:** a API Fastify ganha um método por conta em `usuarios`, códigos de 6 dígitos presos a um pedido aleatório e limites de envio no Postgres. O front troca a tela de login por uma entrada em etapas e ganha páginas públicas fora do `AuthGate`. Tudo sobe com `CADASTRO_ABERTO=false`.

**Tech Stack:** Fastify 5, pg, node-pg-migrate, nodemailer 9.0.5, google-auth-library 10.9.1, React 19, Capacitor 8.7.2, @capgo/capacitor-social-login 8.7.13.

**Spec:** `docs/superpowers/specs/2026-12-24-conta-publica-design.md`

## Regras da execução

- Branch `feat/conta-publica`, criada de `feat/app-android`, no mesmo worktree.
- Commits só no nome do Angelo, sem `Co-Authored-By`. Push, VPS e DNS exigem "sim" na hora.
- Nenhum e-mail, código, senha ou token em log ou na conversa. O Angelo digita a senha da caixa direto no `.env`.
- Banco local: `DATABASE_URL=postgres://hercules:hercules@localhost:5432/hercules_dev`, passado na linha de comando. Não ler `.env`.
- Os comandos `npx tsx` da API rodam de `apps/api`; os do front, de `apps/web`.

## Arquivos

| Arquivo | Papel |
|---|---|
| `apps/api/migrations/1787000000000_conta-publica.sql` | colunas novas, códigos, envios e nonces |
| `apps/api/src/lib/senha.ts` | scrypt assíncrono e regra de tamanho |
| `apps/api/src/lib/rate-limit.ts` | limite por chave com máximo próprio |
| `apps/api/src/lib/conta-regras.ts` | normalização de e-mail e nome, código e HMAC (puro) |
| `apps/api/src/lib/nonce.ts` | nonce assinado do Google (puro) |
| `apps/api/src/lib/google.ts` | confere o token do Google |
| `apps/api/src/lib/mailer.ts`, `emails.ts` | envio e textos |
| `apps/api/src/lib/fichas-iniciais.ts` | conteúdo das fichas (puro) |
| `apps/api/src/db/codigos.ts` | pedidos, códigos e teto de envios |
| `apps/api/src/db/contas.ts` | criar, achar e excluir contas novas; boas-vindas |
| `apps/api/src/routes/conta.ts` | rotas novas |
| `apps/api/scripts/smoke-conta.ts` | fluxo completo contra o banco local |
| `apps/web/src/features/auth/Entrada.tsx` | entrar, criar, código, redefinir |
| `apps/web/src/features/auth/google.ts`, `BotaoGoogle.tsx` | Google no app e no site |
| `apps/web/src/features/auth/cadastro-pendente.ts`, `dados-locais.ts` | etapa salva; limpeza do aparelho |
| `apps/web/src/features/auth/BoasVindas.tsx` | dias de treino |
| `apps/web/src/routes/publicas/*` | privacidade, termos e excluir conta |

---

### Task 1: Branch, dependências e migration

**Files:**
- Create: `apps/api/migrations/1787000000000_conta-publica.sql`
- Modify: `apps/api/package.json`

- [x] **Step 1: Branch e pacotes**

```bash
cd /c/Cerberus/repos/hercules/.worktrees/feat-app-android
git status --short && git checkout -b feat/conta-publica
pnpm --filter @hercules/api add -E nodemailer@9.0.5 google-auth-library@10.9.1
pnpm --filter @hercules/api add -DE @types/nodemailer@8.0.1
```

- [x] **Step 2: Migration**

```sql
-- Up Migration
-- Conta pública: um método de entrada por conta. As contas que já existem ficam 'usuario'.
ALTER TABLE usuarios
  ADD COLUMN metodo           TEXT NOT NULL DEFAULT 'usuario' CHECK (metodo IN ('usuario','email','google')),
  ADD COLUMN nome             TEXT,
  ADD COLUMN email            TEXT UNIQUE CHECK (email = lower(btrim(email))),
  ADD COLUMN google_id        TEXT UNIQUE,
  ADD COLUMN termos_versao    TEXT,
  ADD COLUMN termos_aceitos_em TIMESTAMPTZ,
  ADD COLUMN boas_vindas_em   TIMESTAMPTZ,
  ALTER COLUMN usuario DROP NOT NULL,
  ALTER COLUMN senha_hash DROP NOT NULL;

UPDATE usuarios SET boas_vindas_em = now();

ALTER TABLE usuarios ADD CONSTRAINT usuarios_metodo_campos CHECK (
  (metodo = 'usuario' AND usuario IS NOT NULL AND senha_hash IS NOT NULL AND email IS NULL AND google_id IS NULL) OR
  (metodo = 'email'   AND usuario IS NULL AND senha_hash IS NOT NULL AND email IS NOT NULL AND google_id IS NULL
                      AND nome IS NOT NULL AND termos_aceitos_em IS NOT NULL) OR
  (metodo = 'google'  AND usuario IS NULL AND senha_hash IS NULL AND email IS NOT NULL AND google_id IS NOT NULL
                      AND nome IS NOT NULL AND termos_aceitos_em IS NOT NULL)
);

-- id é o "pedido": aleatório, fica no aparelho, e o código só vale junto dele.
CREATE TABLE codigos_email (
  id            TEXT PRIMARY KEY,
  finalidade    TEXT NOT NULL CHECK (finalidade IN ('cadastro','senha','exclusao')),
  email         TEXT NOT NULL,
  codigo_hash   TEXT NOT NULL,
  tentativas    SMALLINT NOT NULL DEFAULT 0,
  enviado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em     TIMESTAMPTZ NOT NULL,
  nome          TEXT,
  senha_hash    TEXT,
  termos_versao TEXT,
  CHECK (finalidade <> 'cadastro' OR (nome IS NOT NULL AND senha_hash IS NOT NULL AND termos_versao IS NOT NULL))
);
CREATE INDEX ix_codigos_email_expira ON codigos_email (expira_em);

-- Um registro por pedido de código, enviado ou não: é o que sustenta os limites.
CREATE TABLE envios_email (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  finalidade TEXT NOT NULL,
  email      TEXT NOT NULL,
  ip         TEXT NOT NULL,
  enviado    BOOLEAN NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_envios_email_criado ON envios_email (criado_em);

CREATE TABLE nonces_usados (
  nonce     TEXT PRIMARY KEY,
  expira_em TIMESTAMPTZ NOT NULL
);

-- Down Migration
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM usuarios WHERE metodo <> 'usuario') THEN
    RAISE EXCEPTION 'Existem contas novas; voltar a migration apagaria o acesso delas.';
  END IF;
END $$;
DROP TABLE nonces_usados;
DROP TABLE envios_email;
DROP TABLE codigos_email;
ALTER TABLE usuarios DROP CONSTRAINT usuarios_metodo_campos;
ALTER TABLE usuarios
  DROP COLUMN metodo, DROP COLUMN nome, DROP COLUMN email, DROP COLUMN google_id,
  DROP COLUMN termos_versao, DROP COLUMN termos_aceitos_em, DROP COLUMN boas_vindas_em,
  ALTER COLUMN usuario SET NOT NULL, ALTER COLUMN senha_hash SET NOT NULL;
```

- [x] **Step 3: Subir, descer e subir de novo**

```bash
cd apps/api; export DATABASE_URL=postgres://hercules:hercules@localhost:5432/hercules_dev
npx node-pg-migrate up -m migrations -j sql && npx node-pg-migrate down -m migrations -j sql && npx node-pg-migrate up -m migrations -j sql
npx tsx scripts/smoke-auth.ts
```

Expected: três "Migrations complete!" e "TODOS OS CHECKS PASSARAM".

- [x] **Step 4: Commit**

```bash
git add apps/api pnpm-lock.yaml && git commit -m "feat(api): estrutura de contas por e-mail e Google"
```

---

### Task 2: Senha assíncrona, limites por conta e regras puras

**Files:**
- Create: `apps/api/src/lib/conta-regras.ts`, `apps/api/src/lib/conta-regras.test.ts`, `apps/api/src/lib/rate-limit.test.ts`
- Modify: `apps/api/src/lib/senha.ts`, `senha.test.ts`, `rate-limit.ts`, `apps/api/src/routes/auth.ts`, `usuarios.ts`, `apps/api/src/config.ts`, `apps/api/scripts/gerar-hash.ts`, `smoke-usuarios.ts`, `smoke-isolamento.ts`

- [x] **Step 1: Testes que falham**

`conta-regras.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { codigoConfere, gerarCodigo, hashCodigo, normalizarEmail, normalizarNome } from "./conta-regras.js";

test("normalizarEmail tira espaços e maiúsculas, e recusa inválido", () => {
  assert.equal(normalizarEmail("  Ana@Exemplo.COM "), "ana@exemplo.com");
  for (const ruim of ["", "ana", "ana@", "@x.com", "a b@x.com", "ana@x", "a@x.com\nBcc: b@x.com", "a@x.com,b@x.com", 5, null, `${"a".repeat(250)}@x.com`]) {
    assert.equal(normalizarEmail(ruim), null, String(ruim));
  }
});

test("normalizarNome aceita 1 a 60 caracteres e junta espaços", () => {
  assert.equal(normalizarNome("  Ana   Maria "), "Ana Maria");
  assert.equal(normalizarNome("   "), null);
  assert.equal(normalizarNome("a".repeat(61)), null);
  assert.equal(normalizarNome(3), null);
});

test("gerarCodigo tem sempre 6 dígitos", () => {
  for (let i = 0; i < 500; i++) assert.match(gerarCodigo(), /^\d{6}$/);
});

test("o código só confere com o mesmo pedido e o mesmo segredo", () => {
  const h = hashCodigo("segredo", "pedido-1", "123456");
  assert.equal(codigoConfere("segredo", "pedido-1", "123456", h), true);
  assert.equal(codigoConfere("segredo", "pedido-2", "123456", h), false);
  assert.equal(codigoConfere("outro", "pedido-1", "123456", h), false);
  assert.equal(codigoConfere("segredo", "pedido-1", "654321", h), false);
});
```

`rate-limit.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { checarLimite, registrarFalha } from "./rate-limit.js";

test("bloqueia no máximo da chave, sem afetar outra", () => {
  for (let i = 0; i < 5; i++) registrarFalha("conta:a", 1000, 5);
  assert.equal(checarLimite("conta:a", 1001).permitido, false);
  assert.equal(checarLimite("conta:b", 1001).permitido, true);
});

test("cada chave tem o próprio máximo", () => {
  for (let i = 0; i < 49; i++) registrarFalha("ip:x", 1000, 50);
  assert.equal(checarLimite("ip:x", 1001).permitido, true);
  registrarFalha("ip:x", 1001, 50);
  assert.equal(checarLimite("ip:x", 1002).permitido, false);
});
```

Em `senha.test.ts`, tornar os três testes `async`, usar `await` em `hashSenha` e `verificarSenha`, e acrescentar (importando `erroDaSenhaNova`):

```ts
test("senha nova: de 8 a 128 caracteres", () => {
  assert.equal(erroDaSenhaNova("12345678"), null);
  for (const ruim of ["1234567", "x".repeat(129), undefined, 12345678]) assert.ok(erroDaSenhaNova(ruim));
});
```

Run: `cd apps/api && npx tsx --test "src/**/*.test.ts"`
Expected: FAIL, módulo e exportações inexistentes.

- [x] **Step 2: Implementar**

`conta-regras.ts`:

```ts
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

// Simples de propósito: quem valida de verdade é o código enviado. Recusa vírgula e
// quebra de linha para o campo nunca virar mais de um destinatário.
const RE_EMAIL = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"().]{2,}$/;

export function normalizarEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && RE_EMAIL.test(e) ? e : null;
}

export function normalizarNome(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.trim().replace(/\s+/g, " ");
  return n.length >= 1 && n.length <= 60 ? n : null;
}

export function gerarCodigo(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCodigo(segredo: string, pedido: string, codigo: string): string {
  return createHmac("sha256", segredo).update(`${pedido}|${codigo}`).digest("base64url");
}

export function codigoConfere(segredo: string, pedido: string, codigo: string, hash: string): boolean {
  const a = Buffer.from(hashCodigo(segredo, pedido, codigo));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}
```

`senha.ts`:

```ts
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Parâmetros scrypt (128*N*r = 16MB, dentro do maxmem padrão de 32MB).
const N = 16384, r = 8, p = 1, KEYLEN = 32;

// Assíncrono: a versão síncrona para a API inteira a cada senha conferida.
function derivar(senha: string, salt: Buffer, tamanho: number, opcoes: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, erro) => scrypt(senha, salt, tamanho, opcoes, (e, chave) => (e ? erro(e) : ok(chave))));
}

export function erroDaSenhaNova(v: unknown): string | null {
  return typeof v === "string" && v.length >= 8 && v.length <= 128 ? null : "a senha precisa ter de 8 a 128 caracteres";
}

export async function hashSenha(senha: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derivar(senha, salt, KEYLEN, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verificarSenha(senha: string, armazenado: string): Promise<boolean> {
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, sN, sr, sp, saltB64, hashB64] = partes;
  const esperado = Buffer.from(hashB64!, "base64");
  try {
    const calc = await derivar(senha, Buffer.from(saltB64!, "base64"), esperado.length, { N: Number(sN), r: Number(sr), p: Number(sp) });
    return calc.length === esperado.length && timingSafeEqual(calc, esperado);
  } catch {
    return false;
  }
}

// Conta inexistente gasta o mesmo tempo de uma senha errada, para a demora não revelar quem tem conta.
let hashFalso: Promise<string> | null = null;
export async function gastarTempoDeSenha(senha: string): Promise<void> {
  hashFalso ??= hashSenha("conta inexistente");
  await verificarSenha(senha, await hashFalso);
}
```

`rate-limit.ts`: apagar `const MAX = 5;`, trocar a assinatura por `registrarFalha(chave: string, agora: number, max: number)` e a comparação por `if (r.fails >= max)`. Trocar o comentário do topo por:

```ts
// Rate limit em memória (instância única). Cada chave tem o próprio máximo de falhas
// em 15 min; ao atingir, bloqueia por LOCK_MS. Reinício zera.
```

`config.ts`: trocar `appSenha` (sem uso; conferir com `grep -rn appSenha apps/api/src`) por:

```ts
  cadastroAberto: process.env.CADASTRO_ABERTO === "true",
  // Assina códigos e nonces. Obrigatório em produção; as rotas novas recusam sem ele.
  contaSegredo: process.env.CONTA_SEGREDO ?? (isProd ? "" : "segredo-de-desenvolvimento"),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT ?? 465),
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPass: process.env.SMTP_PASS ?? "",
  smtpFrom: process.env.SMTP_FROM ?? "Hércules <herculesapp.fit@gmail.com>",
  emailsPorDia: Number(process.env.EMAILS_POR_DIA ?? 200),
```

Nas rotas `auth.ts` e `usuarios.ts`: `await` em toda chamada de senha e, nos três pontos que definem senha, trocar o teste de tamanho por:

```ts
    const erroSenha = erroDaSenhaNova(body.senhaNova);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
```

(em `POST /usuarios` o campo é `body.senha`; depois do teste, usar `body.senha!`). O login fica completo na Task 3. `gerar-hash.ts`: `console.log(await hashSenha(senha));`. Nos dois smokes, as senhas criadas passam a ter 8 caracteres (`"12345678"`) nas criações, resets e logins correspondentes.

- [x] **Step 3: Ver passar**

```bash
cd apps/api && npx tsx --test "src/**/*.test.ts" && npx tsc --noEmit
```

Expected: todos passam. O `tsc` ainda acusa só `registrarFalha` em `auth.ts`; corrigir já com `registrarFalha(ip, agora, 5)`.

- [x] **Step 4: Commit**

```bash
git add apps/api && git commit -m "feat(api): senha de 8 caracteres sem travar a API e limites por chave"
```

---

### Task 3: Contas no banco, login por e-mail ou usuário

**Files:**
- Create: `apps/api/src/db/contas.ts`
- Modify: `apps/api/src/db/usuarios.ts`, `apps/api/src/lib/auth.ts`, `apps/api/src/routes/auth.ts`, `usuarios.ts`, `packages/shared/src/index.ts`

- [x] **Step 1: Tipos no shared**

Trocar `Usuario` e `UsuarioAtual` e acrescentar o resto:

```ts
export type MetodoConta = "usuario" | "email" | "google";
export interface Usuario {
  id: string;
  usuario: string; // o que aparece na tela: nome, ou o usuário das contas antigas
  email: string | null;
  metodo: MetodoConta;
  admin: boolean;
  criadoEm: string;
}
export interface UsuarioAtual {
  id: string;
  usuario: string;
  email: string | null;
  metodo: MetodoConta;
  admin: boolean;
  boasVindas: boolean; // ainda precisa escolher as fichas iniciais
}

export const TERMOS_VERSAO = "2026-12-24";
export interface AceiteInput { maiorDe18ETermos: boolean; dadosSaudeELocal: boolean }
export interface CadastroInput extends AceiteInput { nome: string; email: string; senha: string }
export interface PedidoCodigo { pedido: string }
export interface ConfirmarCodigoInput { pedido: string; codigo: string }
export interface RedefinirSenhaInput extends ConfirmarCodigoInput { senhaNova: string }
export interface LoginGoogleInput { idToken: string; aceite?: AceiteInput }
export interface ExcluirContaInput { senha?: string; idToken?: string }
export interface BoasVindasInput { dias: 2 | 3 | 4 | null }
```

- [x] **Step 2: `db/usuarios.ts`**

```ts
export interface UsuarioRow {
  id: string; usuario: string | null; nome: string | null; email: string | null; metodo: MetodoConta;
  google_id: string | null; senha_hash: string | null; admin: boolean; criado_em: Date; boas_vindas_em: Date | null;
}
const COLS = "id, usuario, nome, email, metodo, google_id, senha_hash, admin, criado_em, boas_vindas_em";

export function nomeExibido(r: UsuarioRow): string {
  return r.nome ?? r.usuario ?? "";
}
function toUsuario(r: UsuarioRow): Usuario {
  return { id: r.id, usuario: nomeExibido(r), email: r.email, metodo: r.metodo, admin: r.admin, criadoEm: r.criado_em.toISOString() };
}
```

Importar `MetodoConta`; usar `COLS` em todos os `SELECT` e no `RETURNING`; `listar` ordena por `COALESCE(nome, usuario)`. Em `criar`, o `INSERT` ganha `boas_vindas_em` com `now()`. Acrescentar:

```ts
export async function buscarPorEmail(email: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT ${COLS} FROM usuarios WHERE email = $1`, [email]);
  return rows[0] ?? null;
}
export async function buscarPorGoogle(googleId: string): Promise<UsuarioRow | null> {
  const { rows } = await db().query<UsuarioRow>(`SELECT ${COLS} FROM usuarios WHERE google_id = $1`, [googleId]);
  return rows[0] ?? null;
}
```

- [x] **Step 3: `db/contas.ts`**

```ts
import { ulid } from "ulid";
import type { PoolClient } from "pg";
import { pool } from "./pool.js";

export async function emTransacao<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

export function ehDuplicado(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "23505";
}

type NovaConta =
  | { metodo: "email"; nome: string; email: string; senhaHash: string; termosVersao: string }
  | { metodo: "google"; nome: string; email: string; googleId: string; termosVersao: string };

export async function criarConta(c: PoolClient, n: NovaConta): Promise<string> {
  const id = ulid();
  await c.query(
    `INSERT INTO usuarios (id, metodo, nome, email, senha_hash, google_id, termos_versao, termos_aceitos_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
    [id, n.metodo, n.nome, n.email, n.metodo === "email" ? n.senhaHash : null, n.metodo === "google" ? n.googleId : null, n.termosVersao],
  );
  return id;
}

// As chaves estrangeiras apagam em cascata fichas, treinos, corridas, perfil, exercícios
// próprios e acessos. O bloqueio impede dois admins de saírem ao mesmo tempo.
export async function excluirConta(id: string): Promise<"ok" | "ultimo-admin" | "inexistente"> {
  return emTransacao(async (c) => {
    const { rows } = await c.query<{ id: string }>(`SELECT id FROM usuarios WHERE admin ORDER BY id FOR UPDATE`);
    if (rows.length === 1 && rows[0]!.id === id) return "ultimo-admin";
    const alvo = await c.query<{ email: string | null }>(`DELETE FROM usuarios WHERE id = $1 RETURNING email`, [id]);
    if (alvo.rowCount === 0) return "inexistente";
    if (alvo.rows[0]!.email) {
      await c.query(`DELETE FROM codigos_email WHERE email = $1`, [alvo.rows[0]!.email]);
      // Tira o endereço, mas mantém a contagem do teto diário de envios.
      await c.query(`UPDATE envios_email SET email = '' WHERE email = $1`, [alvo.rows[0]!.email]);
    }
    return "ok";
  });
}
```

- [x] **Step 4: Login e sessão**

Em `lib/auth.ts`, `resolverUsuario` devolve:

```ts
  return {
    id: u.id, usuario: usuariosDb.nomeExibido(u), email: u.email, metodo: u.metodo, admin: u.admin,
    boasVindas: u.boas_vindas_em === null,
  };
```

E ganha a função usada por todas as entradas:

```ts
export async function abrirSessao(reply: FastifyReply, usuarioId: string): Promise<{ token: string }> {
  const token = gerarToken();
  await usuariosDb.criarSessao(token, usuarioId, expiraEm());
  reply.header("set-cookie", cookieSessao(token));
  // Cookie serve o PWA (mesma origem); o token no corpo serve o app nativo, em Authorization: Bearer.
  return { token };
}
```

Em `routes/auth.ts`, a rota de login:

```ts
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as Partial<LoginInput>;
    const login = typeof body.usuario === "string" ? body.usuario.trim() : "";
    const senha = typeof body.senha === "string" ? body.senha.slice(0, 128) : "";
    const agora = Date.now();
    const ip = clientIp(req);
    // Por conta E conexão: no 4G muita gente divide o mesmo IP, e um erro alheio não pode bloquear.
    const chaveConta = `login:${ip}|${login.toLowerCase().slice(0, 254)}`;
    const chaveIp = `login-ip:${ip}`;
    for (const chave of [chaveConta, chaveIp]) {
      const lim = checarLimite(chave, agora);
      if (!lim.permitido) {
        reply.header("retry-after", String(lim.esperaSeg ?? 60));
        return reply.code(429).send({ error: "muitas tentativas; tente novamente em alguns minutos" });
      }
    }
    const email = normalizarEmail(login);
    const u = email ? await usuariosDb.buscarPorEmail(email) : login ? await usuariosDb.buscarPorUsuario(login) : null;
    let certo = false;
    if (u?.senha_hash) certo = await verificarSenha(senha, u.senha_hash);
    else await gastarTempoDeSenha(senha);
    if (!u || !certo) {
      registrarFalha(chaveConta, agora, 5);
      registrarFalha(chaveIp, agora, 50);
      return reply.code(401).send({ error: "usuário ou senha incorretos" });
    }
    registrarSucesso(chaveConta);
    return abrirSessao(reply, u.id);
  });
```

`auth/check` passa a `return req.usuario;` quando logado. Em `/conta/senha`: responder 422 "sua conta entra com o Google e não tem senha" se `!u.senha_hash`. Em `usuarios.ts`: o reset de senha de conta `google` responde 422 com a mesma ideia, e a exclusão pelo admin usa `excluirConta`.

- [x] **Step 5: Verificar e commitar**

```bash
cd apps/api && npx tsc --noEmit && npx tsx --test "src/**/*.test.ts" && for s in auth usuarios isolamento; do npx tsx scripts/smoke-$s.ts | tail -1; done
git add apps packages && git commit -m "feat(api): login por e-mail ou usuario, com bloqueio por conta"
```

Expected: três "TODOS OS CHECKS PASSARAM". O `tsc` do web pode acusar o tipo novo de `Usuario`; é ajustado na Task 8.

---

### Task 4: E-mails e códigos

**Files:**
- Create: `apps/api/src/lib/mailer.ts`, `apps/api/src/lib/emails.ts`, `apps/api/src/db/codigos.ts`

- [x] **Step 1: `mailer.ts`**

```ts
import nodemailer, { type Transporter } from "nodemailer";
import { config, isProd } from "../config.js";

export interface Email { assunto: string; texto: string }
let transporte: Transporter | null = null;

// Só fora de produção e sem SMTP: é de onde o smoke lê o código.
export const emailsDeTeste: (Email & { para: string })[] = [];

export function emailConfigurado(): boolean {
  return config.smtpHost !== "" || !isProd;
}

export async function enviarEmail(para: string, e: Email): Promise<void> {
  if (!config.smtpHost) {
    if (isProd) throw new Error("SMTP não configurado");
    emailsDeTeste.push({ para, ...e });
    console.log(`[mailer] não enviado (sem SMTP)\n${e.assunto}\n${e.texto}`);
    return;
  }
  transporte ??= nodemailer.createTransport({
    host: config.smtpHost, port: config.smtpPort, secure: config.smtpPort === 465, requireTLS: config.smtpPort !== 465,
    auth: { user: config.smtpUser, pass: config.smtpPass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  await transporte.sendMail({ from: config.smtpFrom, to: para, subject: e.assunto, text: e.texto });
}
```

- [x] **Step 2: `emails.ts`**

Só texto, sem link e sem nada digitado pela pessoa.

```ts
import type { Email } from "./mailer.js";

const RODAPE = "\n\nSe não foi você, ignore este e-mail.\n\nHércules, por Corrêa Info";
const validade = "O código vale por 15 minutos. Não passe para ninguém.";

export const emailCadastro = (codigo: string): Email => ({
  assunto: `${codigo} é o seu código do Hércules`,
  texto: `Seu código para criar a conta no Hércules é ${codigo}.\n\n${validade}${RODAPE}`,
});
export const emailSenha = (codigo: string): Email => ({
  assunto: `${codigo} é o código para trocar sua senha`,
  texto: `Seu código para criar uma senha nova no Hércules é ${codigo}.\n\n${validade}${RODAPE}`,
});
export const emailExclusao = (codigo: string): Email => ({
  assunto: `${codigo} é o código para excluir sua conta`,
  texto: `Seu código para EXCLUIR sua conta no Hércules é ${codigo}.\n\nA exclusão apaga fichas, treinos e corridas, e não pode ser desfeita.\n\n${validade}${RODAPE}`,
});
export const emailJaTemConta = (google: boolean): Email => ({
  assunto: "Você já tem conta no Hércules",
  texto: (google
    ? 'Alguém tentou criar uma conta com este e-mail, mas ela já existe e entra com o Google. No app, toque em "Entrar com Google".'
    : 'Alguém tentou criar uma conta com este e-mail, mas ela já existe. No app, entre com e-mail e senha, ou toque em "Esqueci a senha".') + RODAPE,
});
export const emailSemSenha = (): Email => ({
  assunto: "Sua conta do Hércules entra com o Google",
  texto: `Você pediu para trocar a senha, mas sua conta entra com o Google e não tem senha. No app, toque em "Entrar com Google".${RODAPE}`,
});
```

- [x] **Step 3: `db/codigos.ts`**

```ts
import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { config } from "../config.js";
import { codigoConfere, gerarCodigo, hashCodigo } from "../lib/conta-regras.js";
import { emTransacao } from "./contas.js";
import { pool } from "./pool.js";

export type Finalidade = "cadastro" | "senha" | "exclusao";
export interface CadastroPendente { nome: string; senhaHash: string; termosVersao: string }
export interface CodigoRow { email: string; nome: string | null; senha_hash: string | null; termos_versao: string | null }

const POR_EMAIL = 5, POR_IP = 20, RESERVA_FORA_DO_CADASTRO = 50;

export const novoPedido = (): string => randomBytes(24).toString("base64url");

// Conta e registra na mesma transação, em fila, para pedidos simultâneos não furarem o teto.
// Não olha se a conta existe: a resposta tem de ser igual nos dois casos.
export async function reservarEnvio(finalidade: Finalidade, email: string, ip: string, enviado: boolean): Promise<"ok" | "limite" | "teto"> {
  return emTransacao(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('hercules.envios_email'))`);
    const { rows } = await c.query<{ email: number; ip: number; total: number }>(
      `SELECT count(*) FILTER (WHERE email = $1 AND finalidade = $2)::int AS email,
              count(*) FILTER (WHERE ip = $3)::int AS ip,
              count(*) FILTER (WHERE enviado)::int AS total
         FROM envios_email WHERE criado_em > now() - interval '24 hours'`,
      [email, finalidade, ip],
    );
    const n = rows[0]!;
    if (n.email >= POR_EMAIL || n.ip >= POR_IP) return "limite";
    const teto = finalidade === "cadastro" ? config.emailsPorDia - RESERVA_FORA_DO_CADASTRO : config.emailsPorDia;
    if (n.total >= teto) return "teto";
    await c.query(`INSERT INTO envios_email (finalidade, email, ip, enviado) VALUES ($1, $2, $3, $4)`, [finalidade, email, ip, enviado]);
    return "ok";
  });
}

export async function criarPedido(finalidade: Finalidade, email: string, cadastro?: CadastroPendente): Promise<{ pedido: string; codigo: string }> {
  const pedido = novoPedido();
  const codigo = gerarCodigo();
  await pool!.query(
    `INSERT INTO codigos_email (id, finalidade, email, codigo_hash, expira_em, nome, senha_hash, termos_versao)
     VALUES ($1, $2, $3, $4, now() + interval '15 minutes', $5, $6, $7)`,
    [pedido, finalidade, email, hashCodigo(config.contaSegredo, pedido, codigo), cadastro?.nome ?? null, cadastro?.senhaHash ?? null, cadastro?.termosVersao ?? null],
  );
  return { pedido, codigo };
}

export async function buscarPedido(pedido: string): Promise<{ finalidade: Finalidade; email: string } | null> {
  const { rows } = await pool!.query<{ finalidade: Finalidade; email: string }>(
    `SELECT finalidade, email FROM codigos_email
      WHERE id = $1 AND expira_em > now() AND enviado_em < now() - interval '55 seconds'`, [pedido]);
  return rows[0] ?? null;
}

export async function trocarCodigo(pedido: string): Promise<string | null> {
  const codigo = gerarCodigo();
  const r = await pool!.query(
    `UPDATE codigos_email SET codigo_hash = $2, tentativas = 0, enviado_em = now(), expira_em = now() + interval '15 minutes'
      WHERE id = $1 AND enviado_em < now() - interval '55 seconds'`,
    [pedido, hashCodigo(config.contaSegredo, pedido, codigo)]);
  return r.rowCount === 1 ? codigo : null;
}

// Certo: consome o pedido e executa `fazer` na mesma transação. Errado: grava a tentativa.
// O UPDATE trava a linha, então dois envios simultâneos do mesmo código rendem um só sucesso.
export async function usarCodigo<T>(finalidade: Finalidade, pedido: string, codigo: string, fazer: (c: PoolClient, r: CodigoRow) => Promise<T>): Promise<T | null> {
  return emTransacao(async (c) => {
    const { rows } = await c.query<CodigoRow & { codigo_hash: string }>(
      `UPDATE codigos_email SET tentativas = tentativas + 1
        WHERE id = $1 AND finalidade = $2 AND expira_em > now() AND tentativas < 5
        RETURNING email, nome, senha_hash, termos_versao, codigo_hash`,
      [pedido, finalidade]);
    const r = rows[0];
    if (!r || !codigoConfere(config.contaSegredo, pedido, codigo, r.codigo_hash)) return null;
    await c.query(`DELETE FROM codigos_email WHERE id = $1`, [pedido]);
    return fazer(c, r);
  });
}

export async function limparVencidos(): Promise<void> {
  await pool!.query(`DELETE FROM codigos_email WHERE expira_em < now()`);
  await pool!.query(`DELETE FROM envios_email WHERE criado_em < now() - interval '48 hours'`);
  await pool!.query(`DELETE FROM nonces_usados WHERE expira_em < now()`);
  await pool!.query(`DELETE FROM sessoes_auth WHERE expira_em < now()`);
}
```

Em `server.ts`, depois do worker do descanso:

```ts
    // Apaga códigos, cadastros não concluídos e IPs de limite vencidos.
    const limpar = (): void => void limparVencidos().catch((e: unknown) => app.log.error(e));
    if (config.databaseUrl) { limpar(); setInterval(limpar, 60 * 60 * 1000); }
```

- [x] **Step 4: Verificar e commitar**

```bash
cd apps/api && npx tsc --noEmit
git add apps/api && git commit -m "feat(api): codigos por e-mail com teto de envio"
```

---

### Task 5: Fichas iniciais

**Files:**
- Create: `apps/api/src/lib/fichas-iniciais.ts`, `apps/api/src/lib/fichas-iniciais.test.ts`
- Modify: `apps/api/src/db/contas.ts`

- [x] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FICHAS_INICIAIS, prescricao } from "./fichas-iniciais.js";

const catalogo = new Set((JSON.parse(readFileSync(new URL("../../seeds/exercicios.seed.json", import.meta.url), "utf8").replace(/^\uFEFF/, "")) as { id: string }[]).map((e) => e.id));

test("todo exercício das fichas existe no catálogo e não repete na mesma ficha", () => {
  for (const fichas of Object.values(FICHAS_INICIAIS)) for (const f of fichas) {
    assert.equal(new Set(f.exercicios).size, f.exercicios.length, f.nome);
    for (const id of f.exercicios) assert.ok(catalogo.has(id), id);
  }
});

test("a quantidade de dias marcados é a escolhida, sem dia repetido", () => {
  for (const [dias, fichas] of Object.entries(FICHAS_INICIAIS)) {
    const marcados = fichas.flatMap((f) => f.dias);
    assert.equal(marcados.length, Number(dias));
    assert.equal(new Set(marcados).size, Number(dias));
  }
});

test("panturrilha e abdômen: 15 repetições e 60 s; o resto, 12 e 90 s", () => {
  assert.deepEqual(prescricao("crunches"), { reps: "15", descansoSeg: 60 });
  assert.deepEqual(prescricao("machine-leg-press"), { reps: "12", descansoSeg: 90 });
});
```

Run: `npx tsx --test src/lib/fichas-iniciais.test.ts`. Expected: FAIL, módulo não encontrado.

- [x] **Step 2: Implementar**

```ts
// Sugestão geral para iniciantes. Mudança de conteúdo passa pela revisão do Angelo.
export type DiasIniciais = 2 | 3 | 4;
export interface FichaInicial { nome: string; dias: number[]; exercicios: string[] } // 0 = domingo

export const FICHAS_INICIAIS: Record<DiasIniciais, FichaInicial[]> = {
  2: [
    { nome: "Corpo inteiro A", dias: [1], exercicios: ["machine-leg-press", "machine-chest-press", "machine-pulldown", "seated-leg-curl", "machine-lateral-raise", "crunches"] },
    { nome: "Corpo inteiro B", dias: [4], exercicios: ["dumbbell-goblet-squat", "chest-supported-dumbbell-row", "selectorized-overhead-press-machine", "machine-hip-thrust", "dumbbell-curl", "cable-rope-pushdown"] },
  ],
  3: [
    { nome: "A - Peito, ombro e tríceps", dias: [1], exercicios: ["machine-chest-press", "dumbbell-incline-bench-press", "selectorized-overhead-press-machine", "machine-lateral-raise", "cable-rope-pushdown"] },
    { nome: "B - Costas e bíceps", dias: [3], exercicios: ["machine-pulldown", "chest-supported-dumbbell-row", "reverse-pec-deck", "dumbbell-curl", "dumbbell-hammer-curl"] },
    { nome: "C - Pernas e abdômen", dias: [5], exercicios: ["machine-leg-press", "machine-leg-extension", "seated-leg-curl", "machine-hip-thrust", "standing-calf-raise-machine", "crunches"] },
  ],
  4: [
    { nome: "Superior A", dias: [1], exercicios: ["machine-chest-press", "machine-pulldown", "selectorized-overhead-press-machine", "dumbbell-curl", "cable-rope-pushdown"] },
    { nome: "Inferior A", dias: [2], exercicios: ["machine-leg-press", "seated-leg-curl", "machine-leg-extension", "standing-calf-raise-machine", "crunches"] },
    { nome: "Superior B", dias: [4], exercicios: ["dumbbell-incline-bench-press", "chest-supported-dumbbell-row", "machine-lateral-raise", "reverse-pec-deck", "dumbbell-hammer-curl"] },
    { nome: "Inferior B", dias: [5], exercicios: ["dumbbell-goblet-squat", "machine-hip-thrust", "machine-hip-abduction", "machine-seated-calf-raise", "crunches"] },
  ],
};

const LEVES = new Set(["crunches", "standing-calf-raise-machine", "machine-seated-calf-raise"]);
export function prescricao(id: string): { reps: string; descansoSeg: number } {
  return LEVES.has(id) ? { reps: "15", descansoSeg: 60 } : { reps: "12", descansoSeg: 90 };
}
```

Em `db/contas.ts` (importar `randomUUID` de `node:crypto` e `FICHAS_INICIAIS`, `prescricao`, `DiasIniciais`):

```ts
// `dias` nulo = pulou. Só a primeira chamada grava; repetir não duplica as fichas.
export async function concluirBoasVindas(usuarioId: string, dias: DiasIniciais | null): Promise<void> {
  await emTransacao(async (c) => {
    const primeira = await c.query(`UPDATE usuarios SET boas_vindas_em = now() WHERE id = $1 AND boas_vindas_em IS NULL`, [usuarioId]);
    if (primeira.rowCount !== 1 || dias === null) return;
    for (const [i, ficha] of FICHAS_INICIAIS[dias].entries()) {
      const rotinaId = ulid();
      await c.query(`INSERT INTO rotinas (id, usuario_id, nome, posicao, dias_semana) VALUES ($1, $2, $3, $4, $5)`, [rotinaId, usuarioId, ficha.nome, i, ficha.dias]);
      for (const [j, exercicioId] of ficha.exercicios.entries()) {
        const { reps, descansoSeg } = prescricao(exercicioId);
        const vinculo = ulid();
        await c.query(
          `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg) VALUES ($1, $2, $3, $4, 3, $5, $6)`,
          [vinculo, rotinaId, exercicioId, j, reps, descansoSeg]);
        for (let n = 1; n <= 3; n++) {
          await c.query(`INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo) VALUES ($1, $2, $3, $4)`, [randomUUID(), vinculo, n, reps]);
        }
      }
    }
  });
}
```

- [x] **Step 3: Ver passar e commitar**

```bash
cd apps/api && npx tsx --test src/lib/fichas-iniciais.test.ts && npx tsc --noEmit
git add apps/api && git commit -m "feat(api): fichas iniciais para 2, 3 ou 4 dias"
```

---

### Task 6: Google no servidor

**Files:**
- Create: `apps/api/src/lib/nonce.ts`, `nonce.test.ts`, `google.ts`
- Modify: `apps/api/src/db/contas.ts`

- [x] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarNonce, nonceValido } from "./nonce.js";

test("nonce vale 10 minutos e só com o mesmo segredo", () => {
  const n = gerarNonce("s", 1_000_000);
  assert.equal(nonceValido("s", n, 1_000_000 + 9 * 60_000), true);
  assert.equal(nonceValido("s", n, 1_000_000 + 11 * 60_000), false);
  assert.equal(nonceValido("outro", n, 1_000_000), false);
});

test("nonce alterado ou malformado não vale", () => {
  const n = gerarNonce("s", 1_000_000);
  for (const ruim of ["", "a.b", "a.b.c", n.replace(/^\d+/, "9999999999999"), `${n}x`]) assert.equal(nonceValido("s", ruim, 1_000_000), false, ruim);
});
```

- [x] **Step 2: Implementar**

`nonce.ts`:

```ts
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const NONCE_MS = 10 * 60 * 1000;
const assinar = (segredo: string, base: string): string => createHmac("sha256", segredo).update(`nonce|${base}`).digest("base64url");

// Assinado em vez de gravado: pedir nonce não escreve no banco. Só o usado é registrado.
export function gerarNonce(segredo: string, agora: number): string {
  const base = `${agora + NONCE_MS}.${randomBytes(16).toString("base64url")}`;
  return `${base}.${assinar(segredo, base)}`;
}

export function nonceValido(segredo: string, nonce: string, agora: number): boolean {
  const [validade, aleatorio, assinatura, ...resto] = nonce.split(".");
  if (!validade || !aleatorio || !assinatura || resto.length > 0) return false;
  const a = Buffer.from(assinar(segredo, `${validade}.${aleatorio}`));
  const b = Buffer.from(assinatura);
  return a.length === b.length && timingSafeEqual(a, b) && Number(validade) > agora;
}
```

`google.ts`:

```ts
import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { normalizarEmail, normalizarNome } from "./conta-regras.js";
import { nonceValido } from "./nonce.js";

export interface PessoaGoogle { googleId: string; email: string; nome: string; nonce: string }
type Dados = { sub?: string; email?: string; email_verified?: boolean; name?: string; nonce?: string };
type Verificador = (idToken: string) => Promise<Dados | undefined>;

const cliente = new OAuth2Client();
// Confere assinatura, validade, emissor e destinatário.
let verificador: Verificador = async (idToken) =>
  (await cliente.verifyIdToken({ idToken, audience: config.googleClientId })).getPayload();

export function trocarVerificadorNoTeste(v: Verificador): void {
  if (process.env.NODE_ENV === "production") throw new Error("só em teste");
  verificador = v;
}

export async function lerTokenGoogle(idToken: unknown): Promise<PessoaGoogle | null> {
  if (!config.googleClientId || typeof idToken !== "string" || idToken.length > 8192) return null;
  let d: Dados | undefined;
  try { d = await verificador(idToken); } catch { return null; }
  const email = normalizarEmail(d?.email);
  if (!d?.sub || !email || d.email_verified !== true || !d.nonce || !nonceValido(config.contaSegredo, d.nonce, Date.now())) return null;
  return { googleId: d.sub, email, nome: normalizarNome(d.name?.slice(0, 60)) ?? email.split("@")[0]!.slice(0, 60), nonce: d.nonce };
}
```

Em `db/contas.ts` (importar `NONCE_MS`):

```ts
// true só na primeira vez: o mesmo token do Google não abre duas sessões.
export async function gastarNonce(c: Pick<PoolClient, "query">, nonce: string): Promise<boolean> {
  const r = await c.query(`INSERT INTO nonces_usados (nonce, expira_em) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [nonce, new Date(Date.now() + NONCE_MS)]);
  return r.rowCount === 1;
}
```

- [x] **Step 3: Ver passar e commitar**

```bash
cd apps/api && npx tsx --test src/lib/nonce.test.ts && npx tsc --noEmit
git add apps/api && git commit -m "feat(api): confere a identidade do Google"
```

---

### Task 7: Rotas e smoke do fluxo completo

**Files:**
- Create: `apps/api/src/routes/conta.ts`, `apps/api/scripts/smoke-conta.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/package.json`

- [x] **Step 1: Smoke que falha**

```ts
process.env.CADASTRO_ABERTO = "true";
process.env.GOOGLE_CLIENT_ID = "teste";
process.env.SMTP_HOST = "";
const { buildApp } = await import("../src/app.js");
const { pool } = await import("../src/db/pool.js");
const { config } = await import("../src/config.js");
const { emailsDeTeste } = await import("../src/lib/mailer.js");
const { trocarVerificadorNoTeste } = await import("../src/lib/google.js");
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) throw new Error("smoke só roda em banco local");

const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, ok ? "" : extra ?? ""); if (!ok) falhas++; }
type Metodo = "GET" | "POST" | "DELETE";
let ip = 1;
// IP novo por chamada, salvo quando o teste é do próprio limite.
async function chamar(method: Metodo, url: string, payload?: object, token?: string, origem = "https://localhost", deIp = `10.9.${Math.floor(ip / 250)}.${ip++ % 250}`) {
  const r = await app.inject({ method, url: `/api/v1${url}`, payload, headers: { origin: origem, "x-forwarded-for": deIp, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { status: r.statusCode, corpo: (r.body ? r.json() : {}) as Record<string, any> };
}
const esperar = (ms = 150) => new Promise((r) => setTimeout(r, ms));
const codigoPara = (email: string): string => emailsDeTeste.filter((e) => e.para === email).at(-1)?.texto.match(/\b\d{6}\b/)?.[0] ?? "sem-codigo";
const t = Date.now();
const em = (n: string) => `smoke_${n}_${t}@exemplo.com`;
const aceite = { maiorDe18ETermos: true, dadosSaudeELocal: true };
const cad = (email: string, senha = "senha-boa-1") => ({ nome: "Ana Teste", email, senha, ...aceite });

// cadastro
const a = em("a");
check("sem aceite => 422", (await chamar("POST", "/cadastro", { ...cad(a), dadosSaudeELocal: false })).status === 422);
check("senha curta => 422", (await chamar("POST", "/cadastro", cad(a, "1234567"))).status === 422);
const p1 = await chamar("POST", "/cadastro", cad(` ${a.toUpperCase()} `));
check("cadastro => 202 com pedido", p1.status === 202 && typeof p1.corpo.pedido === "string", p1);
const cod1 = codigoPara(a);
check("código errado => 422", (await chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: cod1 === "000000" ? "111111" : "000000" })).status === 422);
const intruso = await chamar("POST", "/cadastro", cad(a, "senha-do-intruso"));
const codIntruso = codigoPara(a);
check("código de outro pedido não serve", (await chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: codIntruso === cod1 ? "999999" : codIntruso })).status === 422);
const dupla = await Promise.all([1, 2].map(() => chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: cod1 })));
check("código certo duas vezes ao mesmo tempo cria uma conta", dupla.map((r) => r.status).sort().join() === "200,422", dupla.map((r) => r.status));
const tokenA = dupla.find((r) => r.status === 200)!.corpo.token as string;
check("pedido do intruso não toma a conta", (await chamar("POST", "/cadastro/confirmar", { pedido: intruso.corpo.pedido, codigo: codIntruso })).status === 422);
const eu = await chamar("GET", "/auth/check", undefined, tokenA);
check("conta nova: nome, método e boas-vindas", eu.corpo.usuario === "Ana Teste" && eu.corpo.metodo === "email" && eu.corpo.boasVindas === true && !eu.corpo.admin, eu.corpo);
const repetido = await chamar("POST", "/cadastro", cad(a));
check("e-mail repetido responde igual e avisa por e-mail", repetido.status === 202 && typeof repetido.corpo.pedido === "string" && emailsDeTeste.at(-1)!.assunto.includes("já tem conta"), repetido);
const muitas = await chamar("POST", "/cadastro", cad(em("tent")));
for (let i = 0; i < 5; i++) await chamar("POST", "/cadastro/confirmar", { pedido: muitas.corpo.pedido, codigo: codigoPara(em("tent")) === "000000" ? "111111" : "000000" });
check("depois de 5 erros nem o código certo vale", (await chamar("POST", "/cadastro/confirmar", { pedido: muitas.corpo.pedido, codigo: codigoPara(em("tent")) })).status === 422);
const venc = await chamar("POST", "/cadastro", cad(em("venc")));
await pool!.query(`UPDATE codigos_email SET expira_em = now() - interval '1 second' WHERE id = $1`, [venc.corpo.pedido]);
check("código vencido => 422", (await chamar("POST", "/cadastro/confirmar", { pedido: venc.corpo.pedido, codigo: codigoPara(em("venc")) })).status === 422);

// boas-vindas
check("dias inválidos => 422", (await chamar("POST", "/conta/boas-vindas", { dias: 5 }, tokenA)).status === 422);
await Promise.all([chamar("POST", "/conta/boas-vindas", { dias: 3 }, tokenA), chamar("POST", "/conta/boas-vindas", { dias: 3 }, tokenA)]);
const rotinas = (await chamar("GET", "/rotinas", undefined, tokenA)).corpo as unknown as { id: string; diasSemana: number[] }[];
check("3 fichas, sem duplicar", rotinas.length === 3 && rotinas.map((r) => r.diasSemana[0]).join() === "1,3,5", rotinas);
const det = (await chamar("GET", `/rotinas/${rotinas[0]!.id}`, undefined, tokenA)).corpo;
check("ficha com 5 exercícios de 3 séries", det.exercicios.length === 5 && det.exercicios.every((e: any) => e.series.length === 3), det.exercicios?.length);

// senha
check("login por e-mail", (await chamar("POST", "/login", { usuario: a, senha: "senha-boa-1" })).status === 200);
const semConta = await chamar("POST", "/senha/codigo", { email: em("ninguem") });
const comConta = await chamar("POST", "/senha/codigo", { email: a }); await esperar();
check("recuperação responde igual com e sem conta", semConta.status === comConta.status && semConta.corpo.pedido.length === comConta.corpo.pedido.length && !emailsDeTeste.some((e) => e.para === em("ninguem")));
check("código de senha não serve para excluir", (await chamar("POST", "/conta/exclusao/confirmar", { pedido: comConta.corpo.pedido, codigo: codigoPara(a) })).status === 422);
const redef = await chamar("POST", "/senha/redefinir", { pedido: comConta.corpo.pedido, codigo: codigoPara(a), senhaNova: "senha-nova-2" });
check("redefinir entra de novo", redef.status === 200 && !!redef.corpo.token, redef);
check("redefinir derruba o acesso antigo", (await chamar("GET", "/auth/check", undefined, tokenA)).status === 401);
check("senha antiga não entra", (await chamar("POST", "/login", { usuario: a, senha: "senha-boa-1" })).status === 401);
const tokenA2 = redef.corpo.token as string;

// google (verificador falso; a conferência real é manual)
let pessoa = { sub: `g_${t}`, email: em("g"), email_verified: true, name: "Gil Google", nonce: "" };
trocarVerificadorNoTeste(async () => ({ ...pessoa }));
const nonce = async () => { pessoa = { ...pessoa, nonce: (await chamar("GET", "/login/google/nonce")).corpo.nonce as string }; };
await nonce();
const falta = await chamar("POST", "/login/google", { idToken: "x" });
check("google novo pede aceite", falta.status === 409 && falta.corpo.motivo === "aceite", falta);
check("google novo no site manda para o app", (await chamar("POST", "/login/google", { idToken: "x", aceite }, undefined, "https://hercules.correainfo.com.br")).corpo.motivo === "so-no-app");
const criouG = await chamar("POST", "/login/google", { idToken: "x", aceite });
check("google com aceite cria a conta", criouG.status === 200, criouG);
check("mesmo token de novo => 401", (await chamar("POST", "/login/google", { idToken: "x" })).status === 401);
await nonce();
check("google existente entra pelo site", (await chamar("POST", "/login/google", { idToken: "x" }, undefined, "https://hercules.correainfo.com.br")).status === 200);
check("conta google não entra com senha", (await chamar("POST", "/login", { usuario: em("g"), senha: "qualquer-1" })).status === 401);
await chamar("POST", "/cadastro", cad(em("g")));
check("cadastro por e-mail em conta google orienta por e-mail", emailsDeTeste.at(-1)!.texto.includes("entra com o Google"));
const pessoaG = pessoa;
pessoa = { ...pessoa, sub: `outro_${t}`, email: a }; await nonce();
check("google com e-mail de conta por senha é recusado", (await chamar("POST", "/login/google", { idToken: "x", aceite })).corpo.motivo === "outro-metodo");
pessoa = { ...pessoaG, sub: `nv_${t}`, email: em("nv"), email_verified: false }; await nonce();
check("e-mail não verificado no google => 401", (await chamar("POST", "/login/google", { idToken: "x", aceite })).status === 401);

// cadastro fechado
(config as { cadastroAberto: boolean }).cadastroAberto = false;
check("fechado: e-mail", (await chamar("POST", "/cadastro", cad(em("f")))).status === 403);
pessoa = { ...pessoaG, sub: `f_${t}`, email: em("f") }; await nonce();
check("fechado: google", (await chamar("POST", "/login/google", { idToken: "x", aceite })).corpo.motivo === "cadastro-fechado");
(config as { cadastroAberto: boolean }).cadastroAberto = true;

// limites
const lim = em("lim"); let ultimo = 0;
for (let i = 0; i < 6; i++) ultimo = (await chamar("POST", "/senha/codigo", { email: lim })).status;
check("6º código no dia para o mesmo e-mail => 429", ultimo === 429, ultimo);
for (let i = 0; i < 5; i++) await chamar("POST", "/login", { usuario: a, senha: "errada-123" }, undefined, undefined, "10.200.0.1");
check("5 erros bloqueiam a conta naquela conexão", (await chamar("POST", "/login", { usuario: a, senha: "senha-nova-2" }, undefined, undefined, "10.200.0.1")).status === 429);
check("mesma conexão, outra pessoa entra", (await chamar("POST", "/login", { usuario: "angelo", senha: "142536" }, undefined, undefined, "10.200.0.1")).status === 200);

// exclusão com tudo dentro
const idA = (await chamar("GET", "/auth/check", undefined, tokenA2)).corpo.id as string;
await pool!.query(`INSERT INTO exercicios (id, nome, origem, usuario_id) VALUES ($1, 'Próprio', 'proprio', $2)`, [`ex_${t}`, idA]);
await pool!.query(`INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao) VALUES ($1, $2, $3, 9)`, [`re_${t}`, rotinas[0]!.id, `ex_${t}`]);
await pool!.query(`INSERT INTO sessoes (id, usuario_id, status) VALUES ($1, $2, 'concluida')`, [`se_${t}`, idA]);
await pool!.query(`INSERT INTO series_registradas (id, sessao_id, exercicio_id, exercicio_nome, posicao_ex, num_serie) VALUES ($1, $2, $3, 'Próprio', 0, 1)`, [`sr_${t}`, `se_${t}`, `ex_${t}`]);
const corrida = await chamar("POST", "/corridas", { id: `co_${t}` }, tokenA2);
check("corrida de teste criada", corrida.status < 300, corrida);
check("excluir com senha errada => 401", (await chamar("DELETE", "/conta", { senha: "errada-123" }, tokenA2)).status === 401);
check("excluir com senha certa => 204", (await chamar("DELETE", "/conta", { senha: "senha-nova-2" }, tokenA2)).status === 204);
const { rows: tabelas } = await pool!.query<{ t: string }>(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'usuario_id'`);
for (const { t: tab } of tabelas) {
  const { rows } = await pool!.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tab} WHERE usuario_id = $1`, [idA]);
  check(`nada sobra em ${tab}`, rows[0]!.n === 0, rows[0]);
}
const exc = await chamar("POST", "/conta/exclusao/codigo", { email: em("g") }); await esperar();
check("exclusão pela web com código, em conta google", (await chamar("POST", "/conta/exclusao/confirmar", { pedido: exc.corpo.pedido, codigo: codigoPara(em("g")) })).status === 204);
check("conta google sumiu, sem sobrar o e-mail", (await pool!.query(`SELECT email FROM usuarios WHERE email = $1 UNION ALL SELECT email FROM envios_email WHERE email = $1 UNION ALL SELECT email FROM codigos_email WHERE email = $1`, [em("g")])).rowCount === 0);
const adm = (await chamar("POST", "/login", { usuario: "angelo", senha: "142536" })).corpo.token as string;
const { rows: admins } = await pool!.query<{ n: number }>(`SELECT count(*)::int AS n FROM usuarios WHERE admin`);
if (admins[0]!.n === 1) check("último admin não se exclui", (await chamar("DELETE", "/conta", { senha: "142536" }, adm)).status === 422);
check("conta antiga não vê boas-vindas", (await chamar("GET", "/auth/check", undefined, adm)).corpo.boasVindas === false);

await pool!.query(`DELETE FROM usuarios WHERE email LIKE 'smoke\\_%'`);
await pool!.query(`DELETE FROM codigos_email WHERE email LIKE 'smoke\\_%'`);
await pool!.query(`DELETE FROM envios_email WHERE ip LIKE '10.9.%'`);
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
```

Em `package.json`: `"smoke:conta": "tsx scripts/smoke-conta.ts"`.

Run: `npx tsx scripts/smoke-conta.ts`. Expected: FALHA nas rotas novas, com 404 ou 401.

- [x] **Step 2: `routes/conta.ts`**

```ts
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { TERMOS_VERSAO, type AceiteInput, type BoasVindasInput, type CadastroInput, type ConfirmarCodigoInput, type ExcluirContaInput, type LoginGoogleInput, type RedefinirSenhaInput } from "@hercules/shared";
import { config } from "../config.js";
import { abrirSessao, clientIp, cookieLimpo } from "../lib/auth.js";
import { normalizarEmail, normalizarNome } from "../lib/conta-regras.js";
import { emailCadastro, emailExclusao, emailJaTemConta, emailSemSenha, emailSenha } from "../lib/emails.js";
import type { DiasIniciais } from "../lib/fichas-iniciais.js";
import { lerTokenGoogle } from "../lib/google.js";
import { emailConfigurado, enviarEmail, type Email } from "../lib/mailer.js";
import { gerarNonce } from "../lib/nonce.js";
import { checarLimite, registrarFalha } from "../lib/rate-limit.js";
import { erroDaSenhaNova, hashSenha, verificarSenha } from "../lib/senha.js";
import * as codigos from "../db/codigos.js";
import * as contas from "../db/contas.js";
import * as usuariosDb from "../db/usuarios.js";

const ORIGEM_APP = "https://localhost";
export const ROTAS_ABERTAS_CONTA = new Set([
  "/api/v1/cadastro", "/api/v1/cadastro/confirmar", "/api/v1/codigo/reenviar",
  "/api/v1/login/google", "/api/v1/login/google/nonce",
  "/api/v1/senha/codigo", "/api/v1/senha/redefinir",
  "/api/v1/conta/exclusao/codigo", "/api/v1/conta/exclusao/confirmar",
]);

const aceitou = (a: Partial<AceiteInput> | undefined): boolean => a?.maiorDe18ETermos === true && a.dadosSaudeELocal === true;
const CODIGO_INVALIDO = { error: "código incorreto ou vencido" };
const FECHADO = { error: "o cadastro ainda não está aberto", motivo: "cadastro-fechado" };

export async function contaRoutes(app: FastifyInstance): Promise<void> {
  // Sem segredo, códigos e nonces seriam falsificáveis.
  app.addHook("preHandler", async (req, reply) => {
    if (!config.contaSegredo && ROTAS_ABERTAS_CONTA.has(req.routeOptions.url ?? "")) return reply.code(503).send({ error: "indisponível no momento" });
  });

  // Fora da espera da resposta, para a demora não revelar se a conta existe. O log não leva o endereço.
  function enviarDepois(req: FastifyRequest, para: string, e: Email): void {
    void enviarEmail(para, e).catch((erro: unknown) => req.log.error({ codigo: (erro as { code?: string }).code }, "falha ao enviar e-mail"));
  }

  async function podeEnviar(req: FastifyRequest, reply: FastifyReply, f: codigos.Finalidade, email: string, enviado: boolean): Promise<boolean> {
    if (!emailConfigurado()) { reply.code(503).send({ error: "envio de e-mail indisponível no momento" }); return false; }
    const r = await codigos.reservarEnvio(f, email, clientIp(req), enviado);
    if (r === "ok") return true;
    if (r === "limite") reply.code(429).send({ error: "muitos pedidos de código; tente de novo amanhã" });
    else reply.code(503).send({ error: "não conseguimos enviar e-mails agora; tente mais tarde ou entre com o Google" });
    return false;
  }

  function lerCodigo(req: FastifyRequest, reply: FastifyReply): ConfirmarCodigoInput | null {
    const b = (req.body ?? {}) as Partial<ConfirmarCodigoInput>;
    const chave = `codigo-ip:${clientIp(req)}`;
    if (!checarLimite(chave, Date.now()).permitido) { reply.code(429).send({ error: "muitas tentativas; aguarde alguns minutos" }); return null; }
    if (typeof b.pedido !== "string" || typeof b.codigo !== "string" || !/^\d{6}$/.test(b.codigo)) { reply.code(422).send(CODIGO_INVALIDO); return null; }
    return { pedido: b.pedido, codigo: b.codigo };
  }
  function codigoErrado(req: FastifyRequest, reply: FastifyReply): FastifyReply {
    registrarFalha(`codigo-ip:${clientIp(req)}`, Date.now(), 30);
    return reply.code(422).send(CODIGO_INVALIDO);
  }

  app.post("/api/v1/cadastro", async (req, reply) => {
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    const b = (req.body ?? {}) as Partial<CadastroInput>;
    const nome = normalizarNome(b.nome), email = normalizarEmail(b.email);
    if (!nome) return reply.code(422).send({ error: "informe seu nome (até 60 caracteres)" });
    if (!email) return reply.code(422).send({ error: "e-mail inválido" });
    const erroSenha = erroDaSenhaNova(b.senha);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    if (!aceitou(b)) return reply.code(422).send({ error: "é preciso aceitar os termos e o uso dos dados" });
    if (!(await podeEnviar(req, reply, "cadastro", email, true))) return reply;
    const senhaHash = await hashSenha(b.senha!); // antes da busca: mesmo tempo nos dois casos
    const existente = await usuariosDb.buscarPorEmail(email);
    let pedido = codigos.novoPedido();
    let msg = emailJaTemConta(existente?.metodo === "google");
    if (!existente) {
      const novo = await codigos.criarPedido("cadastro", email, { nome, senhaHash, termosVersao: TERMOS_VERSAO });
      pedido = novo.pedido;
      msg = emailCadastro(novo.codigo);
    }
    try { await enviarEmail(email, msg); } catch (e) {
      req.log.error({ codigo: (e as { code?: string }).code }, "falha ao enviar e-mail");
      return reply.code(502).send({ error: "não conseguimos enviar o e-mail; tente de novo" });
    }
    return reply.code(202).send({ pedido });
  });

  app.post("/api/v1/cadastro/confirmar", async (req, reply) => {
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    let id: string | null;
    try {
      id = await codigos.usarCodigo("cadastro", b.pedido, b.codigo, (c, r) =>
        contas.criarConta(c, { metodo: "email", nome: r.nome!, email: r.email, senhaHash: r.senha_hash!, termosVersao: r.termos_versao! }));
    } catch (e) {
      if (!contas.ehDuplicado(e)) throw e;
      id = null; // o e-mail virou conta por outro caminho enquanto o código esperava
    }
    if (!id) return codigoErrado(req, reply);
    return abrirSessao(reply, id);
  });

  app.post("/api/v1/codigo/reenviar", async (req, reply) => {
    const { pedido } = (req.body ?? {}) as { pedido?: unknown };
    const p = typeof pedido === "string" ? await codigos.buscarPedido(pedido) : null;
    if (p && emailConfigurado() && (await codigos.reservarEnvio(p.finalidade, p.email, clientIp(req), true)) === "ok") {
      const codigo = await codigos.trocarCodigo(pedido as string);
      const msg = { cadastro: emailCadastro, senha: emailSenha, exclusao: emailExclusao }[p.finalidade];
      if (codigo) enviarDepois(req, p.email, msg(codigo));
    }
    return reply.code(202).send({});
  });

  app.get("/api/v1/login/google/nonce", async () => ({ nonce: gerarNonce(config.contaSegredo, Date.now()) }));

  app.post("/api/v1/login/google", async (req, reply) => {
    const b = (req.body ?? {}) as Partial<LoginGoogleInput>;
    const g = await lerTokenGoogle(b.idToken);
    if (!g) return reply.code(401).send({ error: "não foi possível confirmar sua conta Google" });
    const invalido = { error: "essa entrada já foi usada; tente de novo" };
    const conta = await usuariosDb.buscarPorGoogle(g.googleId);
    if (conta) {
      const ok = await contas.emTransacao((c) => contas.gastarNonce(c, g.nonce));
      return ok ? abrirSessao(reply, conta.id) : reply.code(401).send(invalido);
    }
    if (await usuariosDb.buscarPorEmail(g.email)) return reply.code(409).send({ error: "essa conta entra com e-mail e senha", motivo: "outro-metodo" });
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    if (req.headers.origin !== ORIGEM_APP) return reply.code(409).send({ error: "crie sua conta no app Android", motivo: "so-no-app" });
    if (!aceitou(b.aceite)) return reply.code(409).send({ error: "falta aceitar os termos", motivo: "aceite" });
    try {
      const id = await contas.emTransacao(async (c) =>
        (await contas.gastarNonce(c, g.nonce)) ? contas.criarConta(c, { metodo: "google", nome: g.nome, email: g.email, googleId: g.googleId, termosVersao: TERMOS_VERSAO }) : null);
      return id ? abrirSessao(reply, id) : reply.code(401).send(invalido);
    } catch (e) {
      if (contas.ehDuplicado(e)) return reply.code(409).send({ error: "essa conta já existe; tente entrar de novo", motivo: "outro-metodo" });
      throw e;
    }
  });

  // Recuperação e exclusão respondem igual com ou sem conta.
  async function pedirCodigo(req: FastifyRequest, reply: FastifyReply, f: "senha" | "exclusao"): Promise<FastifyReply> {
    const email = normalizarEmail((req.body as { email?: unknown } | null)?.email);
    if (!email) return reply.code(422).send({ error: "e-mail inválido" });
    const u = await usuariosDb.buscarPorEmail(email);
    if (!(await podeEnviar(req, reply, f, email, u !== null))) return reply;
    let pedido = codigos.novoPedido();
    if (u && f === "senha" && u.metodo === "google") enviarDepois(req, email, emailSemSenha());
    else if (u) {
      const novo = await codigos.criarPedido(f, email);
      pedido = novo.pedido;
      enviarDepois(req, email, f === "senha" ? emailSenha(novo.codigo) : emailExclusao(novo.codigo));
    }
    return reply.code(202).send({ pedido });
  }
  app.post("/api/v1/senha/codigo", (req, reply) => pedirCodigo(req, reply, "senha"));
  app.post("/api/v1/conta/exclusao/codigo", (req, reply) => pedirCodigo(req, reply, "exclusao"));

  app.post("/api/v1/senha/redefinir", async (req, reply) => {
    const senhaNova = (req.body as Partial<RedefinirSenhaInput> | null)?.senhaNova;
    const erroSenha = erroDaSenhaNova(senhaNova);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    const hash = await hashSenha(senhaNova!);
    const id = await codigos.usarCodigo("senha", b.pedido, b.codigo, async (c, r) => {
      const { rows } = await c.query<{ id: string }>(`UPDATE usuarios SET senha_hash = $2 WHERE email = $1 AND metodo = 'email' RETURNING id`, [r.email, hash]);
      if (!rows[0]) return null;
      await c.query(`DELETE FROM sessoes_auth WHERE usuario_id = $1`, [rows[0].id]);
      return rows[0].id;
    });
    if (!id) return codigoErrado(req, reply);
    return abrirSessao(reply, id);
  });

  async function excluir(reply: FastifyReply, id: string): Promise<FastifyReply> {
    if ((await contas.excluirConta(id)) === "ultimo-admin") return reply.code(422).send({ error: "a conta do último admin não pode ser excluída" });
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  }

  app.post("/api/v1/conta/exclusao/confirmar", async (req, reply) => {
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    const id = await codigos.usarCodigo("exclusao", b.pedido, b.codigo, async (c, r) =>
      (await c.query<{ id: string }>(`SELECT id FROM usuarios WHERE email = $1`, [r.email])).rows[0]?.id ?? null);
    return id ? excluir(reply, id) : codigoErrado(req, reply);
  });

  app.delete("/api/v1/conta", async (req, reply) => {
    const b = (req.body ?? {}) as Partial<ExcluirContaInput>;
    const u = (await usuariosDb.buscarPorId(req.usuario!.id))!;
    const chave = `excluir:${u.id}`;
    if (!checarLimite(chave, Date.now()).permitido) return reply.code(429).send({ error: "muitas tentativas; aguarde alguns minutos" });
    let certo = false;
    if (u.senha_hash) certo = typeof b.senha === "string" && (await verificarSenha(b.senha.slice(0, 128), u.senha_hash));
    else {
      const g = await lerTokenGoogle(b.idToken);
      certo = g?.googleId === u.google_id && (await contas.emTransacao((c) => contas.gastarNonce(c, g!.nonce)));
    }
    if (!certo) {
      registrarFalha(chave, Date.now(), 5);
      return reply.code(401).send({ error: u.senha_hash ? "senha incorreta" : "não foi possível confirmar sua conta Google" });
    }
    return excluir(reply, u.id);
  });

  app.post("/api/v1/conta/boas-vindas", async (req, reply) => {
    const { dias } = (req.body ?? {}) as Partial<BoasVindasInput>;
    if (dias !== null && ![2, 3, 4].includes(dias as number)) return reply.code(422).send({ error: "escolha 2, 3 ou 4 dias" });
    await contas.concluirBoasVindas(req.usuario!.id, dias as DiasIniciais | null);
    return reply.code(204).send();
  });
}
```

Em `app.ts`: registrar `contaRoutes` e incluir a lista na regra:

```ts
    const aberto = !rota?.startsWith("/api/") || rota === "/api/v1/login" || rota === "/api/v1/auth/check" || ROTAS_ABERTAS_CONTA.has(rota);
```

- [x] **Step 3: Ver passar tudo**

O DELETE do `apiFetch` já envia corpo. Rodar em paralelo:

```bash
cd apps/api && npx tsc --noEmit && npx tsx --test "src/**/*.test.ts" 2>&1 | grep -E "✖|(pass|fail) [0-9]"
npx tsx scripts/smoke-conta.ts | grep -vE "^OK|mailer|Hércules"
for s in auth usuarios isolamento exercicios rotinas sessao corrida descanso perfil offline evolucao; do echo "$s: $(npx tsx scripts/smoke-$s.ts 2>&1 | tail -1)"; done
pnpm build && (PORT=3099 NODE_ENV=production node dist/server.js & P=$!; sleep 3; curl -s -o /dev/null -w "cadastro em produção sem config: %{http_code}\n" -X POST localhost:3099/api/v1/cadastro -H 'content-type: application/json' -d '{}'; kill $P)
```

Expected: `smoke-conta` sem FALHA; os demais como no `master` (comparar qualquer falha com o checkout do master antes de mexer); a última linha responde 503.

- [x] **Step 4: Commit**

```bash
git add apps/api && git commit -m "feat(api): cadastro, Google, recuperacao de senha e exclusao de conta"
```

---

### Task 8: Dados do aparelho e estado de login no front

**Files:**
- Create: `apps/web/src/features/auth/dados-locais.ts`, `dados-locais.test.ts`, `cadastro-pendente.ts`, `cadastro-pendente.test.ts`
- Modify: `auth-offline.ts`, `auth.api.ts`, `useAuth.ts`, `apps/web/src/services/api-error.ts`, `api.ts`, `apps/web/scripts/test-auth-offline.ts`

- [x] **Step 1: Testes que falham**

`dados-locais.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { chavesDaConta, mudouDeDono, temPendencia } from "./dados-locais.ts";

test("apaga o que é da conta e mantém o que é do aparelho", () => {
  const todas = ["hercules.fila", "hercules.sessao-local", "hercules.descanso", "hercules.corrida.abc", "hercules.auth", "hercules.tokenNativo", "hercules.alarme-exato.dispensado", "outra"];
  assert.deepEqual(chavesDaConta(todas), ["hercules.fila", "hercules.sessao-local", "hercules.descanso", "hercules.corrida.abc"]);
});

test("só limpa quando havia outro dono", () => {
  assert.equal(mudouDeDono(null, "a"), false);
  assert.equal(mudouDeDono("a", "a"), false);
  assert.equal(mudouDeDono("a", "b"), true);
});

test("pendência: fila com algo a enviar", () => {
  const vazia = { criar: null, novasSeries: {}, remocoes: [], ordem: null, series: {}, concluir: null };
  assert.equal(temPendencia(vazia), false);
  assert.equal(temPendencia({ ...vazia, series: { s1: { reps: 1 } } }), true);
  assert.equal(temPendencia({ ...vazia, concluir: "s" }), true);
});
```

`cadastro-pendente.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerPendente } from "./cadastro-pendente.ts";

const p = { tipo: "cadastro", pedido: "abc", email: "a@x.com", expiraEm: 2000 };
test("retoma o pedido dentro do prazo", () => assert.deepEqual(lerPendente(JSON.stringify(p), 1000), p));
test("ignora vencido, corrompido e vazio", () => {
  for (const ruim of [JSON.stringify(p), "{", null, "{}"]) assert.equal(lerPendente(ruim, 3000), null);
});
```

Run: `cd apps/web && npx tsx --test "src/features/auth/*.test.ts"`. Expected: FAIL, módulos não encontrados.

- [x] **Step 2: Implementar**

`dados-locais.ts`:

```ts
import type { FilaPersistida } from "../sessao/fila-salvamento.ts";
import { limparCacheApi } from "./auth-offline.ts";

const EXATAS = ["hercules.fila", "hercules.sessao-local", "hercules.descanso"];
const DONO = "hercules.dono";

export function chavesDaConta(todas: string[]): string[] {
  return todas.filter((c) => EXATAS.includes(c) || c.startsWith("hercules.corrida."));
}
export function mudouDeDono(anterior: string | null, atual: string): boolean {
  return anterior !== null && anterior !== atual;
}
export function temPendencia(f: FilaPersistida): boolean {
  return !!(f.criar || f.ordem || f.concluir || f.remocoes.length || Object.keys(f.novasSeries).length || Object.keys(f.series).length);
}

export async function limparDadosLocais(): Promise<void> {
  for (const c of chavesDaConta(Object.keys(localStorage))) localStorage.removeItem(c);
  localStorage.removeItem(DONO);
  await limparCacheApi();
}

// Roda antes de desenhar o app: cobre também a sessão que venceu e foi trocada por outra pessoa.
export async function garantirDono(id: string): Promise<void> {
  if (mudouDeDono(localStorage.getItem(DONO), id)) await limparDadosLocais();
  localStorage.setItem(DONO, id);
}
```

`cadastro-pendente.ts`:

```ts
// Quem sai do app para ler o e-mail volta na tela do código. A senha nunca é guardada.
export interface Pendente { tipo: "cadastro" | "senha"; pedido: string; email: string; expiraEm: number }
const CHAVE = "hercules.codigo-pendente";

export function lerPendente(bruto: string | null, agora: number): Pendente | null {
  try {
    const p = JSON.parse(bruto ?? "null") as Partial<Pendente> | null;
    if (!p || (p.tipo !== "cadastro" && p.tipo !== "senha") || !p.pedido || !p.email || !p.expiraEm || p.expiraEm <= agora) return null;
    return { tipo: p.tipo, pedido: p.pedido, email: p.email, expiraEm: p.expiraEm };
  } catch { return null; }
}
export const carregarPendente = (): Pendente | null => lerPendente(localStorage.getItem(CHAVE), Date.now());
export const salvarPendente = (p: Pendente): void => localStorage.setItem(CHAVE, JSON.stringify(p));
export const limparPendente = (): void => localStorage.removeItem(CHAVE);
```

`api-error.ts`: o construtor vira `constructor(public status: number, message: string, public motivo?: string)`. Em `api.ts`, no ramo de erro:

```ts
    const motivo = data && typeof data === "object" && "motivo" in data ? String((data as { motivo: unknown }).motivo) : undefined;
    throw new ApiError(res.status, msg, motivo);
```

`auth-offline.ts`: `AuthPersistido` passa a:

```ts
export interface AuthPersistido {
  usuario: string;
  admin: boolean;
  metodo: MetodoConta;
  email: string | null;
  boasVindas: boolean;
}
export type ResultadoAuth =
  | { tipo: "ok"; conta: UsuarioAtual }
  | { tipo: "deslogar" }
  | { tipo: "offline" };
```

`resolverAuth`, no caso `ok`: `const { usuario, admin, metodo, email, boasVindas } = r.conta; return { usuario, admin, metodo, email, boasVindas };`. `carregarAuth` devolve, para o que foi salvo por versão antiga, `metodo: a.metodo ?? "usuario"`, `email: a.email ?? null`, `boasVindas: a.boasVindas ?? false`. Ajustar os casos de `scripts/test-auth-offline.ts` a esse formato.

`auth.api.ts`: `checarAuth` devolve `{ tipo: "ok", conta: await apiFetch<UsuarioAtual>("/api/v1/auth/check") }`. Acrescentar:

```ts
function guardar({ token }: { token: string }): void {
  if (Capacitor.isNativePlatform() && token) salvarTokenNativo(token);
}
const post = <T>(rota: string, body: unknown): Promise<T> => apiFetch<T>(`/api/v1${rota}`, { method: "POST", body });

export const cadastrar = (b: CadastroInput): Promise<PedidoCodigo> => post("/cadastro", b);
export const confirmarCadastro = async (b: ConfirmarCodigoInput): Promise<void> => guardar(await post("/cadastro/confirmar", b));
export const reenviarCodigo = (pedido: string): Promise<void> => post("/codigo/reenviar", { pedido });
export const pedirCodigoSenha = (email: string): Promise<PedidoCodigo> => post("/senha/codigo", { email });
export const redefinirSenha = async (b: RedefinirSenhaInput): Promise<void> => guardar(await post("/senha/redefinir", b));
export const nonceGoogle = async (): Promise<string> => (await apiFetch<{ nonce: string }>("/api/v1/login/google/nonce")).nonce;
export const entrarGoogle = async (b: LoginGoogleInput): Promise<void> => guardar(await post("/login/google", b));
export const boasVindas = (dias: BoasVindasInput["dias"]): Promise<void> => post("/conta/boas-vindas", { dias });
export const excluirConta = async (b: ExcluirContaInput): Promise<void> => {
  await apiFetch("/api/v1/conta", { method: "DELETE", body: b });
  if (Capacitor.isNativePlatform()) limparTokenNativo();
};
export const pedirCodigoExclusao = (email: string): Promise<PedidoCodigo> => post("/conta/exclusao/codigo", { email });
export const confirmarExclusao = (b: ConfirmarCodigoInput): Promise<void> => post("/conta/exclusao/confirmar", b);
```

`login` passa a usar `guardar`. O `nonce` não pode sair do cache do Android: em `api.ts`, `guardavel` exclui também `caminho !== "/api/v1/login/google/nonce"`.

`useAuth.ts`: o estado ganha `metodo`, `email` e `boasVindas`; `setLogado` sai se `grep -rn setLogado apps/web/src` não achar uso. `carregar`:

```ts
  carregar: async () => {
    const r = await checarAuth();
    if (r.tipo === "ok") await garantirDono(r.conta.id);
    const estado = resolverAuth(r, carregarAuth());
    if (estado) salvarAuth(estado);
    else limparAuth();
    set({ ...(estado ?? DESLOGADO), carregando: false });
  },
  limpar: () => { limparAuth(); set(DESLOGADO); },
```

com `const DESLOGADO = { usuario: null, admin: false, metodo: "usuario" as MetodoConta, email: null, boasVindas: false };`.

- [x] **Step 3: Ver passar e commitar**

```bash
cd apps/web && npx tsc --noEmit && npx tsx --test "src/**/*.test.ts" && pnpm test:auth-offline
git add apps/web && git commit -m "feat(web): dados do aparelho nao passam de uma conta para outra"
```

---

### Task 9: Google no app e no site

**Files:**
- Create: `apps/web/src/features/auth/google.ts`, `BotaoGoogle.tsx`
- Modify: `apps/web/package.json`, `apps/web/capacitor.config.ts`, `apps/web/scripts/android/build.ts`

- [x] **Step 1: Plugin só com o Google**

```bash
pnpm --filter @hercules/web add -E @capgo/capacitor-social-login@8.7.13
```

Em `capacitor.config.ts`, `SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false } }`. O `cap sync` grava isso no plugin; em `gradle.properties` não faz efeito, e o SDK do Facebook e a permissão `AD_ID` entram no APK. O `build.ts` falha se eles voltarem ao manifesto.

- [x] **Step 2: `google.ts`**

```ts
import { ehAndroid } from "../../lib/plataforma.ts";
import { nonceGoogle } from "./auth.api.ts";

export const CLIENTE_GOOGLE: string = import.meta.env?.VITE_GOOGLE_CLIENT_ID ?? "";

// App: tela nativa do Android. Devolve null se a pessoa fechar.
export async function tokenGoogleNoApp(): Promise<string | null> {
  const { SocialLogin } = await import("@capgo/capacitor-social-login");
  await SocialLogin.initialize({ google: { webClientId: CLIENTE_GOOGLE, mode: "online" } });
  try {
    const { result } = await SocialLogin.login({ provider: "google", options: { nonce: await nonceGoogle(), style: "standard" } });
    return result.responseType === "online" ? result.idToken : null;
  } catch (e) {
    if (/cancel/i.test((e as Error).message ?? "")) return null;
    throw e;
  }
}

interface Gis {
  accounts: { id: {
    initialize: (o: { client_id: string; nonce: string; callback: (r: { credential: string }) => void }) => void;
    renderButton: (el: HTMLElement, o: object) => void;
  } };
}

// Site: o Google exige o botão desenhado por ele.
export async function desenharBotaoGoogle(el: HTMLElement, aoReceber: (idToken: string) => void): Promise<void> {
  const w = window as unknown as { google?: Gis };
  if (!w.google?.accounts) {
    await new Promise<void>((ok, erro) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = () => ok();
      s.onerror = () => erro(new Error("Google indisponível"));
      document.head.append(s);
    });
  }
  w.google!.accounts.id.initialize({ client_id: CLIENTE_GOOGLE, nonce: await nonceGoogle(), callback: (r) => aoReceber(r.credential) });
  el.replaceChildren();
  w.google!.accounts.id.renderButton(el, { theme: "outline", size: "large", shape: "pill", text: "signin_with", locale: "pt-BR", width: 320 });
}

export const googleDisponivel = (): boolean => CLIENTE_GOOGLE !== "";
export const googleNativo = ehAndroid;
```

- [x] **Step 3: `BotaoGoogle.tsx`**

O `versao` obriga um nonce novo depois de cada uso no site, porque o servidor só aceita cada um uma vez.

```tsx
import { useEffect, useRef, useState } from "react";
import { desenharBotaoGoogle, googleDisponivel, googleNativo, tokenGoogleNoApp } from "./google.ts";

export function BotaoGoogle({ aoReceber, aoFalhar, texto = "Entrar com Google" }: { aoReceber: (idToken: string) => Promise<void>; aoFalhar: (msg: string) => void; texto?: string }) {
  const alvo = useRef<HTMLDivElement>(null);
  const receber = useRef(aoReceber);
  receber.current = aoReceber;
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const nativo = googleNativo();

  useEffect(() => {
    if (nativo || !googleDisponivel() || !alvo.current) return;
    const el = alvo.current;
    // Se o script não carregar, o botão some e o login por e-mail continua.
    void desenharBotaoGoogle(el, (t) => void receber.current(t).finally(() => setVersao((v) => v + 1))).catch(() => el.replaceChildren());
  }, [nativo, versao]);

  if (!googleDisponivel()) return null;
  if (!nativo) return <div ref={alvo} className="flex min-h-11 justify-center" />;

  async function tocar(): Promise<void> {
    setOcupado(true);
    try {
      const t = await tokenGoogleNoApp();
      if (t) await aoReceber(t);
    } catch { aoFalhar("Não foi possível entrar com o Google. Tente de novo."); }
    finally { setOcupado(false); }
  }
  return (
    <button type="button" disabled={ocupado} onClick={() => void tocar()} className="flex w-full items-center justify-center gap-3 rounded-full bg-white py-4 font-semibold text-black disabled:opacity-50">
      <img src="/google-g.svg" alt="" width={20} height={20} />{texto}
    </button>
  );
}
```

`public/google-g.svg`: o "G" oficial das diretrizes de marca do Google, sem alteração.

- [x] **Step 4: Conferir o pacote e commitar**

```bash
cd apps/web && npx tsc --noEmit && VITE_API_URL=http://localhost:3001 pnpm android:build assembleDebug
/c/android-sdk/build-tools/35.0.0/aapt2.exe dump xmltree --file AndroidManifest.xml android/app/build/outputs/apk/debug/app-debug.apk | grep -iE "facebook|AD_ID|appleid"
git add apps/web pnpm-lock.yaml && git commit -m "feat(web): entrada com Google no app e no site"
```

Expected: o `grep` não acha nada. Se achar, remover com `tools:node="remove"` no manifesto antes de seguir.

---

### Task 10: Telas de entrada e boas-vindas

**Files:**
- Create: `apps/web/src/features/auth/Entrada.tsx`, `CampoCodigo.tsx`, `Aceites.tsx`, `BoasVindas.tsx`
- Modify: `AuthGate.tsx`, `apps/web/src/main.tsx`

- [x] **Step 1: `CampoCodigo.tsx`**

```tsx
import { useEffect, useState } from "react";
import { input } from "../../lib/ui.ts";
import { reenviarCodigo } from "./auth.api.ts";

export function CampoCodigo({ pedido, valor, aoMudar }: { pedido: string; valor: string; aoMudar: (v: string) => void }) {
  const [liberaEm, setLiberaEm] = useState(() => Date.now() + 60_000);
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  const falta = Math.max(0, Math.ceil((liberaEm - agora) / 1000));
  return (
    <div>
      <input value={valor} onChange={(e) => aoMudar(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code"
        placeholder="000000" aria-label="Código de 6 números" className={`${input} text-center font-display text-3xl tracking-[0.4em]`} />
      <button type="button" disabled={falta > 0} className="mt-3 w-full py-2 text-sm text-neutral-300 underline disabled:no-underline disabled:opacity-60"
        onClick={() => { setLiberaEm(Date.now() + 60_000); void reenviarCodigo(pedido).catch(() => {}); }}>
        {falta > 0 ? `Reenviar código em ${falta}s` : "Reenviar código"}
      </button>
    </div>
  );
}
```

- [x] **Step 2: `Aceites.tsx`**

```tsx
import type { AceiteInput } from "@hercules/shared";

const link = "text-acento underline";
export const ACEITE_VAZIO: AceiteInput = { maiorDe18ETermos: false, dadosSaudeELocal: false };
export const aceitou = (a: AceiteInput): boolean => a.maiorDe18ETermos && a.dadosSaudeELocal;

export function Aceites({ valor, aoMudar }: { valor: AceiteInput; aoMudar: (v: AceiteInput) => void }) {
  return (
    <div className="space-y-3 text-sm text-neutral-300">
      <label className="flex gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-acento" checked={valor.maiorDe18ETermos} onChange={(e) => aoMudar({ ...valor, maiorDe18ETermos: e.target.checked })} />
        <span>Tenho 18 anos ou mais e aceito os <a href="/termos" className={link}>Termos de uso</a>.</span>
      </label>
      <label className="flex gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-acento" checked={valor.dadosSaudeELocal} onChange={(e) => aoMudar({ ...valor, dadosSaudeELocal: e.target.checked })} />
        <span>Concordo com o uso dos meus dados de treino, peso, altura e localização nas corridas, como explica a <a href="/privacidade" className={link}>Política de privacidade</a>.</span>
      </label>
    </div>
  );
}
```

- [x] **Step 3: `Entrada.tsx`**

Os campos digitados ficam em `sessionStorage`, exceto a senha, para voltar dos Termos sem perder nome e e-mail.

```tsx
import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "../../services/api-error.ts";
import { ehAndroid } from "../../lib/plataforma.ts";
import { btnPrimario, erro as erroCls, input, telaSimples } from "../../lib/ui.ts";
import { Aceites, ACEITE_VAZIO, aceitou } from "./Aceites.tsx";
import { BotaoGoogle } from "./BotaoGoogle.tsx";
import { CampoCodigo } from "./CampoCodigo.tsx";
import { cadastrar, confirmarCadastro, entrarGoogle, login, pedirCodigoSenha, redefinirSenha } from "./auth.api.ts";
import { carregarPendente, limparPendente, salvarPendente, type Pendente } from "./cadastro-pendente.ts";

type Etapa = "entrar" | "criar" | "esqueci" | "codigo" | "aceite-google";
const RASCUNHO = "hercules.rascunho-cadastro";
const lerRascunho = (): { nome: string; email: string } => {
  try { return { nome: "", email: "", ...(JSON.parse(sessionStorage.getItem(RASCUNHO) ?? "{}") as object) }; } catch { return { nome: "", email: "" }; }
};

export function Entrada({ aoEntrar, extra }: { aoEntrar: () => Promise<void>; extra?: ReactNode }) {
  const [pendente, setPendente] = useState<Pendente | null>(carregarPendente);
  const [rascunho, setRascunho] = useState(lerRascunho);
  const [etapa, setEtapa] = useState<Etapa>(pendente ? "codigo" : rascunho.nome ? "criar" : "entrar");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [aceite, setAceite] = useState(ACEITE_VAZIO);
  const [tokenGoogle, setTokenGoogle] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function ir(e: Etapa): void { setEtapa(e); setMsg(null); setSenha(""); setCodigo(""); setAceite(ACEITE_VAZIO); }
  function mudarRascunho(r: typeof rascunho): void { setRascunho(r); sessionStorage.setItem(RASCUNHO, JSON.stringify(r)); }
  function esquecer(): void { limparPendente(); sessionStorage.removeItem(RASCUNHO); setPendente(null); }

  function mostrar(e: unknown): void {
    if (!(e instanceof ApiError)) return setMsg("Sem conexão. Confira a internet e tente de novo.");
    setMsg(e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".");
  }
  async function tentar(fn: () => Promise<void>): Promise<void> {
    setOcupado(true); setMsg(null);
    try { await fn(); } catch (e) { mostrar(e); } finally { setOcupado(false); }
  }
  async function concluir(): Promise<void> { esquecer(); await aoEntrar(); }

  async function google(idToken: string): Promise<void> {
    await tentar(async () => {
      try { await entrarGoogle({ idToken }); } catch (e) {
        if (e instanceof ApiError && e.motivo === "aceite") { ir("aceite-google"); setTokenGoogle(idToken); return; }
        throw e;
      }
      await concluir();
    });
  }
  function abrirCodigo(tipo: Pendente["tipo"], pedido: string, email: string): void {
    const p: Pendente = { tipo, pedido, email, expiraEm: Date.now() + 15 * 60_000 };
    salvarPendente(p); setPendente(p); ir("codigo");
  }

  function enviar(e: FormEvent): void {
    e.preventDefault();
    void tentar(async () => {
      if (etapa === "entrar") { await login(usuario.trim(), senha); return concluir(); }
      if (etapa === "criar") return abrirCodigo("cadastro", (await cadastrar({ ...rascunho, senha, ...aceite })).pedido, rascunho.email.trim());
      if (etapa === "esqueci") return abrirCodigo("senha", (await pedirCodigoSenha(rascunho.email)).pedido, rascunho.email.trim());
      if (etapa === "aceite-google") { await entrarGoogle({ idToken: tokenGoogle, aceite }); return concluir(); }
      if (pendente!.tipo === "cadastro") await confirmarCadastro({ pedido: pendente!.pedido, codigo });
      else await redefinirSenha({ pedido: pendente!.pedido, codigo, senhaNova: senha });
      return concluir();
    });
  }

  const campoSenha = (rotulo: string, nova: boolean): ReactNode => (
    <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder={rotulo} autoComplete={nova ? "new-password" : "current-password"} className={input} />
  );
  const campoEmail = <input type="email" value={rascunho.email} onChange={(e) => mudarRascunho({ ...rascunho, email: e.target.value })} placeholder="E-mail" autoComplete="email" autoCapitalize="none" className={input} />;
  const redefinindo = etapa === "codigo" && pendente?.tipo === "senha";
  const pronto =
    etapa === "entrar" ? !!usuario.trim() && !!senha
    : etapa === "criar" ? !!rascunho.nome.trim() && !!rascunho.email && senha.length >= 8 && aceitou(aceite)
    : etapa === "esqueci" ? !!rascunho.email
    : etapa === "aceite-google" ? aceitou(aceite)
    : codigo.length === 6 && (!redefinindo || senha.length >= 8);
  const titulo = { entrar: null, criar: "Criar conta", esqueci: "Recuperar senha", codigo: redefinindo ? "Nova senha" : "Confirme seu e-mail", "aceite-google": "Falta pouco" }[etapa];
  const botao = { entrar: "Entrar", criar: "Continuar", esqueci: "Enviar código", codigo: redefinindo ? "Salvar e entrar" : "Confirmar", "aceite-google": "Criar conta" }[etapa];
  const texto = "w-full py-2 text-center text-sm text-neutral-300 underline";

  return (
    <main className={`${telaSimples} grid place-items-center px-6 py-10`}>
      <form onSubmit={enviar} className="w-full max-w-xs space-y-3">
        <h1 className="mb-6 text-center font-display text-5xl uppercase tracking-wide text-acento">Hércules</h1>
        {titulo && <h2 className="text-center text-xl font-bold">{titulo}</h2>}

        {(etapa === "entrar" || etapa === "criar") && <BotaoGoogle aoReceber={google} aoFalhar={setMsg} texto={etapa === "criar" ? "Criar com Google" : "Entrar com Google"} />}
        {etapa === "entrar" && <>
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="E-mail ou usuário" autoComplete="username" autoCapitalize="none" autoCorrect="off" className={input} />
          {campoSenha("Senha", false)}
        </>}
        {etapa === "criar" && <>
          <input value={rascunho.nome} onChange={(e) => mudarRascunho({ ...rascunho, nome: e.target.value })} placeholder="Nome" autoComplete="name" maxLength={60} className={input} />
          {campoEmail}
          {campoSenha("Senha (8 caracteres ou mais)", true)}
          <Aceites valor={aceite} aoMudar={setAceite} />
        </>}
        {etapa === "esqueci" && <>
          <p className="text-sm text-neutral-400">Enviaremos um código para o e-mail da conta. Se você entra com um nome de usuário, fale com herculesapp.fit@gmail.com.</p>
          {campoEmail}
        </>}
        {etapa === "aceite-google" && <Aceites valor={aceite} aoMudar={setAceite} />}
        {etapa === "codigo" && pendente && <>
          <p className="text-sm text-neutral-400">Se o e-mail <span className="text-neutral-100">{pendente.email}</span> estiver certo, o código chega em instantes. Olhe também o spam. Já tem conta? O e-mail explica como entrar.</p>
          <CampoCodigo pedido={pendente.pedido} valor={codigo} aoMudar={setCodigo} />
          {redefinindo && campoSenha("Senha nova (8 caracteres ou mais)", true)}
        </>}

        {msg && <p role="alert" className={erroCls}>{msg}</p>}
        <button type="submit" disabled={ocupado || !pronto} className={btnPrimario}>{ocupado ? "Aguarde…" : botao}</button>

        {etapa === "entrar" && <>
          <button type="button" className={texto} onClick={() => ir("esqueci")}>Esqueci a senha</button>
          {ehAndroid()
            ? <button type="button" className={texto} onClick={() => ir("criar")}>Criar conta</button>
            : <p className="text-center text-sm text-neutral-400">Ainda não tem conta? Crie no app Android.</p>}
          {extra}
        </>}
        {etapa === "codigo" && <button type="button" className={texto} onClick={() => { const t = pendente?.tipo; limparPendente(); setPendente(null); ir(t === "senha" ? "esqueci" : "criar"); }}>Corrigir o e-mail</button>}
        {(etapa === "criar" || etapa === "esqueci" || etapa === "aceite-google") && <button type="button" className={texto} onClick={() => { esquecer(); setRascunho({ nome: "", email: "" }); ir("entrar"); }}>Voltar para entrar</button>}
      </form>
    </main>
  );
}
```

No site, "Corrigir o e-mail" de um cadastro não acontece, porque o cadastro só existe no app.

- [x] **Step 4: `BoasVindas.tsx`**

```tsx
import { useState } from "react";
import type { BoasVindasInput } from "@hercules/shared";
import { btnPrimario, card, erro as erroCls, telaSimples, tituloPagina } from "../../lib/ui.ts";
import { boasVindas } from "./auth.api.ts";

const OPCOES = [
  { dias: 2, nome: "2 dias", detalhe: "Corpo inteiro, segunda e quinta" },
  { dias: 3, nome: "3 dias", detalhe: "A/B/C, segunda, quarta e sexta" },
  { dias: 4, nome: "4 dias", detalhe: "Superior e inferior, segunda, terça, quinta e sexta" },
] as const;

export function BoasVindas({ aoConcluir }: { aoConcluir: () => Promise<void> }) {
  const [dias, setDias] = useState<2 | 3 | 4 | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  async function enviar(d: BoasVindasInput["dias"]): Promise<void> {
    setOcupado(true); setFalhou(false);
    try { await boasVindas(d); await aoConcluir(); } catch { setFalhou(true); } finally { setOcupado(false); }
  }
  return (
    <main className={`${telaSimples} px-5 pb-10 pt-12`}>
      <h1 className={tituloPagina}>Quantos dias por semana você treina?</h1>
      <p className="mt-2 text-neutral-400">Montamos fichas para você começar. Dá para mudar ou apagar depois.</p>
      <div role="radiogroup" className="mt-6 space-y-3">
        {OPCOES.map((o) => (
          <button key={o.dias} type="button" role="radio" aria-checked={dias === o.dias} onClick={() => setDias(o.dias)} className={`${card} w-full border p-5 text-left ${dias === o.dias ? "border-acento" : "border-transparent"}`}>
            <span className="block text-xl font-bold">{o.nome}</span><span className="text-sm text-neutral-400">{o.detalhe}</span>
          </button>
        ))}
      </div>
      <p className="mt-5 text-sm text-neutral-400">Sugestão geral para quem está começando. Não substitui a orientação de um profissional de educação física. Se você tem dor, lesão ou problema de saúde, consulte um médico antes.</p>
      {falhou && <p role="alert" className={`${erroCls} mt-4`}>Não foi possível salvar. Confira a internet e tente de novo.</p>}
      <button type="button" disabled={ocupado || dias === null} onClick={() => void enviar(dias)} className={`${btnPrimario} mt-6`}>Usar estas fichas</button>
      <button type="button" disabled={ocupado} onClick={() => void enviar(null)} className="mt-3 w-full py-3 text-sm text-neutral-300 underline">Pular e começar do zero</button>
    </main>
  );
}
```

- [x] **Step 5: `AuthGate.tsx` e `main.tsx`**

Em `AuthGate`, manter `BotaoInstalar` e trocar o corpo:

```tsx
export function AuthGate({ children }: { children: ReactNode }) {
  const usuarioLogado = useAuth((s) => s.usuario);
  const carregando = useAuth((s) => s.carregando);
  const boasVindas = useAuth((s) => s.boasVindas);
  const carregar = useAuth((s) => s.carregar);
  useEffect(() => { void carregar(); }, [carregar]);

  if (carregando) return <main className={`${telaSimples} grid place-items-center`}><p className="text-neutral-500">Carregando…</p></main>;
  if (usuarioLogado === null) return <Entrada aoEntrar={carregar} extra={ehNativo() ? null : <BotaoInstalar />} />;
  if (boasVindas) return <BoasVindas aoConcluir={carregar} />;
  return <><IndicadorOffline />{children}</>;
}
```

Em `main.tsx`, o roteador passa para fora, e as páginas públicas ficam fora do portão:

```tsx
        <BrowserRouter>
          <Routes>
            <Route path="/privacidade" element={<PrivacidadePage />} />
            <Route path="/termos" element={<TermosPage />} />
            <Route path="/excluir-conta" element={<ExcluirContaPage />} />
            <Route path="*" element={<AuthGate><App /></AuthGate>} />
          </Routes>
        </BrowserRouter>
```

As três páginas nascem na Task 11; commitar as duas tarefas juntas.

---

### Task 11: Páginas públicas, Conta e lista do admin

**Files:**
- Create: `apps/web/src/routes/publicas/PaginaPublica.tsx`, `PrivacidadePage.tsx`, `TermosPage.tsx`, `ExcluirContaPage.tsx`
- Modify: `ContaPage.tsx`, `UsuariosPage.tsx`, `MaisPage.tsx`

- [x] **Step 1: `PaginaPublica.tsx`**

```tsx
import type { ReactNode } from "react";
import { telaSimples, tituloPagina } from "../../lib/ui.ts";

export function PaginaPublica({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className={`${telaSimples} mx-auto max-w-2xl px-5 pb-16 pt-10`}>
      <button type="button" onClick={() => (history.length > 1 ? history.back() : location.assign("/"))} className="text-sm text-neutral-400">‹ Voltar</button>
      <h1 className={`${tituloPagina} mb-5 mt-1`}>{titulo}</h1>
      <div className="space-y-4 text-neutral-300 [&_h2]:pt-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-neutral-100 [&_li]:ml-5 [&_li]:list-disc">{children}</div>
    </main>
  );
}
```

- [x] **Step 2: Textos legais**

Antes de escrever, levantar três fatos: razão social e CNPJ (com o Angelo), país da VPS (`curl -s https://ipinfo.io/108.174.145.225/country`) e as tabelas com dado pessoal (`\d` no banco). Cada afirmação precisa bater com o código. `PrivacidadePage` cobre, nesta ordem: quem é o responsável e o contato; que dados guardamos (nome, e-mail, identificador do Google, peso, altura, objetivo, fichas, treinos, trajetos com hora e posição, IP por até 48 horas para conter abuso); para que servem, com o consentimento específico para saúde e localização; GPS só durante a corrida iniciada pela pessoa, inclusive com a tela apagada; que não há anúncio nem venda de dados; quem participa (VPS e país, Google na entrada e no e-mail, OpenStreetMap, que recebe o IP ao abrir o mapa); por quanto tempo, com exclusão imediata e até 14 dias nos backups; direitos pela LGPD e como pedir; só para maiores de 18; data e versão. `TermosPage` cobre: o que é o app, orientação de saúde da seção 8 da spec, conta e senha, uso indevido, conteúdo dos vídeos com link para `/licencas`, disponibilidade, encerramento e lei brasileira.

Entregar os dois textos ao Angelo para leitura antes do commit.

- [x] **Step 3: `ExcluirContaPage.tsx`**

```tsx
import { useState, type FormEvent } from "react";
import { ApiError } from "../../services/api-error.ts";
import { btnPrimario, erro as erroCls, input } from "../../lib/ui.ts";
import { CampoCodigo } from "../../features/auth/CampoCodigo.tsx";
import { confirmarExclusao, excluirConta, login, logout, pedirCodigoExclusao } from "../../features/auth/auth.api.ts";
import { limparAuth } from "../../features/auth/auth-offline.ts";
import { limparDadosLocais } from "../../features/auth/dados-locais.ts";
import { PaginaPublica } from "./PaginaPublica.tsx";

type Etapa = "email" | "codigo" | "usuario" | "pronto";

export function ExcluirContaPage() {
  const [etapa, setEtapa] = useState<Etapa>("email");
  const [email, setEmail] = useState("");
  const [pedido, setPedido] = useState("");
  const [codigo, setCodigo] = useState("");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent): Promise<void> {
    e.preventDefault(); setMsg(null);
    if (etapa !== "email" && !window.confirm("Excluir a conta e todos os dados? Isso não pode ser desfeito.")) return;
    setOcupado(true);
    try {
      if (etapa === "email") { setPedido((await pedirCodigoExclusao(email)).pedido); setEtapa("codigo"); return; }
      if (etapa === "codigo") await confirmarExclusao({ pedido, codigo });
      else {
        await login(usuario.trim(), senha);
        try { await excluirConta({ senha }); } catch (erro) { await logout().catch(() => {}); throw erro; }
      }
      limparAuth(); await limparDadosLocais(); setEtapa("pronto");
    } catch (erro) { setMsg(erro instanceof ApiError ? erro.message : "Sem conexão. Tente de novo."); }
    finally { setOcupado(false); }
  }

  if (etapa === "pronto") return <PaginaPublica titulo="Conta excluída"><p>Sua conta do Hércules e os dados dela foram apagados. As cópias de segurança somem em até 14 dias.</p></PaginaPublica>;
  const pronto = etapa === "email" ? !!email : etapa === "codigo" ? codigo.length === 6 : !!usuario && !!senha;
  return (
    <PaginaPublica titulo="Excluir conta">
      <p>Aqui você exclui sua conta do Hércules, da Corrêa Info, sem precisar do app.</p>
      <p>São apagados na hora: perfil, fichas, treinos, corridas com trajeto e exercícios que você criou. Não dá para desfazer. As cópias de segurança somem em até 14 dias.</p>
      <form onSubmit={(e) => void enviar(e)} className="max-w-xs space-y-3">
        {etapa === "email" && <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail da conta" autoComplete="email" className={input} />}
        {etapa === "codigo" && <><p className="text-sm">Se existir uma conta com esse e-mail, o código chega em instantes.</p><CampoCodigo pedido={pedido} valor={codigo} aoMudar={setCodigo} /></>}
        {etapa === "usuario" && <>
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="Usuário" autoCapitalize="none" className={input} />
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" className={input} />
        </>}
        {msg && <p role="alert" className={erroCls}>{msg}</p>}
        <button type="submit" disabled={ocupado || !pronto} className={btnPrimario}>{etapa === "email" ? "Enviar código" : "Excluir minha conta"}</button>
        <button type="button" onClick={() => { setMsg(null); setEtapa(etapa === "usuario" ? "email" : "usuario"); }} className="w-full py-2 text-sm underline">{etapa === "usuario" ? "Usar e-mail" : "Minha conta é antiga e entra com usuário"}</button>
      </form>
      <p className="text-sm">Não conseguiu? Escreva para <a className="text-acento underline" href="mailto:herculesapp.fit@gmail.com">herculesapp.fit@gmail.com</a>.</p>
    </PaginaPublica>
  );
}
```

- [x] **Step 4: `ContaPage.tsx`**

O cabeçalho mostra nome, e-mail e "Entra com Google", "Entra com e-mail" ou "Entra com usuário". O bloco de senha só aparece se `metodo !== "google"`. `sair` e a exclusão ficam:

```tsx
  async function encerrar(): Promise<void> { await limparDadosLocais(); limpar(); location.replace("/"); }
  async function sair(): Promise<void> {
    if (temPendencia(carregarFila()) && !window.confirm("Há treino que ainda não foi enviado e será perdido. Sair mesmo assim?")) return;
    await logout().catch(() => {});
    limparTokenNativo(); // sem internet o servidor não responde, mas o aparelho sai
    await encerrar();
  }
  async function excluir(credencial: ExcluirContaInput): Promise<void> {
    setMsgExcluir("");
    try { await excluirConta(credencial); await encerrar(); } catch (e) { setMsgExcluir((e as Error).message); }
  }
```

com `import { carregar as carregarFila } from "../features/sessao/fila-salvamento.ts";`. Abaixo do "Sair":

```tsx
        {!excluindo
          ? <button type="button" onClick={() => setExcluindo(true)} className="mt-6 w-full py-3 text-sm text-red-300 underline">Excluir minha conta</button>
          : <div className={`${card} mt-6 space-y-3 border border-red-900 p-5`}>
              <h2 className="font-bold text-red-300">Excluir minha conta</h2>
              <p className="text-sm text-neutral-300">Apaga agora seu perfil, fichas, treinos, corridas e exercícios criados por você. Não dá para desfazer.</p>
              {metodo === "google"
                ? <BotaoGoogle texto="Confirmar com Google e excluir" aoReceber={(idToken) => excluir({ idToken })} aoFalhar={setMsgExcluir} />
                : <>
                    <input type="password" value={senhaExcluir} onChange={(e) => setSenhaExcluir(e.target.value)} placeholder="Sua senha" className={input} />
                    <button type="button" disabled={!senhaExcluir} onClick={() => void excluir({ senha: senhaExcluir })} className="w-full rounded-full bg-red-700 py-4 font-bold disabled:opacity-50">Excluir tudo</button>
                  </>}
              {msgExcluir && <p role="alert" className="text-sm text-amber-300">{msgExcluir}</p>}
              <button type="button" onClick={() => setExcluindo(false)} className="w-full py-2 text-sm text-neutral-300 underline">Cancelar</button>
            </div>}
```

`UsuariosPage`: abaixo do nome, `{u.email ?? "usuário"} · {u.metodo}` em `text-xs text-neutral-500`; o botão "reset" some quando `u.metodo === "google"`. `MaisPage`: links para `/privacidade` e `/termos` ao lado de Licenças.

- [x] **Step 5: Verificar e commitar (Tasks 10 e 11)**

```bash
cd apps/web && npx tsc --noEmit && npx tsx --test "src/**/*.test.ts" && pnpm build
git add apps/web && git commit -m "feat(web): criar conta, recuperar senha, boas-vindas, exclusao e paginas legais"
```

---

### Task 12: Fluxo completo no emulador e no navegador

- [x] **Step 1: Subir**

API local com `CADASTRO_ABERTO=true` e sem SMTP (o código aparece no log da API local), emulador `hercules_36`, `adb reverse tcp:3001 tcp:3001`, APK de debug com `VITE_API_URL=http://localhost:3001`.

- [x] **Step 2: Roteiro no app**

Cada linha com captura de tela: criar conta por e-mail; sair para outro app no meio e voltar na tela do código; código errado e depois certo; escolher 3 dias e ver as fichas; fazer um treino; sair com treino pendente e ver o aviso; entrar com outra conta e conferir que nada da anterior aparece; recuperar senha; excluir a conta; abrir Termos no meio do cadastro e voltar com nome e e-mail preenchidos; botão voltar em cada etapa; tela de 320 px sem corte.

- [x] **Step 3: Roteiro no site**

`pnpm dev` com o mesmo servidor: entrar com a conta criada no app; ausência de "Criar conta"; `/privacidade`, `/termos` e `/excluir-conta` abrem deslogado; exclusão por código e por usuário; login das contas antigas igual a hoje.

- [x] **Step 4: Regressão completa**

Rodar os testes da API, do web e do shared, os smokes e `pnpm typecheck`. `test:sessao-local` já falhava no `master` (9 casos) e segue fora desta etapa. Corrigir o que aparecer, um commit por correção.

---

### Task 13: Google de verdade

**Depende do Angelo:** conta no Google Cloud.

- [x] **Step 1: Guiar a criação**

Projeto "Hercules"; tela de consentimento externa, com `herculesapp.fit@gmail.com`, links de privacidade e termos, só escopos básicos. Um cliente Web com origens `https://hercules.correainfo.com.br` e `http://localhost:5173`. Dois clientes Android para `com.correainfo.hercules`, com o SHA-1 da chave de debug e o da nossa:

```bash
K=$(ls -d /c/Users/angel/.jdks/hercules-21/jdk-21*)/bin/keytool
"$K" -list -v -keystore ~/.android/debug.keystore -storepass android | grep SHA1
JAVA_HOME=$(cygpath -m /c/Users/angel/.jdks/hercules-21/jdk-21*) /c/android-sdk/build-tools/35.0.0/apksigner.bat verify --print-certs apps/web/android/app/build/outputs/apk/release/app-release.apk | grep SHA-1
```

- [x] **Step 2: Provar**

`GOOGLE_CLIENT_ID` na API e `VITE_GOOGLE_CLIENT_ID` no front recebem o ID do cliente **Web** (é público). `build.ts` passa a exigir `VITE_GOOGLE_CLIENT_ID` em release, como já faz com a API. No emulador, com uma conta Google adicionada pelo Angelo: criar, sair, entrar, excluir. No site: entrar com a mesma conta. Conferir que o `nonce` do token chega sem transformação; se o Android o enviar com hash, `lerTokenGoogle` deve comparar o valor recebido com o esperado, sem retirar a verificação.

- [x] **Step 3: Commit e pendência da etapa 4**

Registrar no ADR que a chave de assinatura da Play precisa virar um terceiro cliente Android após o primeiro envio.

---

### Task 14: E-mail de verdade

**Depende do Angelo:** senha de app da conta `herculesapp.fit@gmail.com` (exige verificação em duas etapas).

- [x] **Step 1: Descobrir o produto e a conexão**

`SMTP_HOST=smtp.gmail.com`. Da VPS, só leitura:

```bash
ssh -i /c/Cerberus/.secrets/berim_vps_root_ed25519 -p 22022 root@108.174.145.225 'for p in 465 587; do timeout 8 bash -c "</dev/tcp/smtp.gmail.com/$p" && echo "$p abre" || echo "$p bloqueada"; done'
```

Se as duas estiverem bloqueadas, **parar e levar ao Angelo**.

- [x] **Step 2: Prova de entrega**

Com as `SMTP_*` definidas pelo Angelo no próprio terminal, enviar um código para um Gmail e um Outlook dele. Nos cabeçalhos, `SPF` ou `DKIM` precisa passar alinhado.

Expected: caixa de entrada nos dois, em até 1 minuto. Spam conta como falha.

---

### Task 15: Backup diário

**PARAR e pedir o "sim" do Angelo.** Cria arquivos e um agendamento na VPS. Antes, ele escolhe o destino da cópia externa.

- [x] **Step 1: Script no repo, `ops/backup-hercules.sh`**

```bash
#!/usr/bin/env bash
# Cópia diária do banco do Hércules, 14 dias. Roda como root pelo systemd.
set -euo pipefail
umask 077
DESTINO=/var/backups/hercules-diario
mkdir -p "$DESTINO"
ARQ="$DESTINO/hercules-$(date +%F).dump"
runuser -u postgres -- pg_dump -Fc hercules > "$ARQ.parcial"
pg_restore --list "$ARQ.parcial" > /dev/null
mv "$ARQ.parcial" "$ARQ"
find "$DESTINO" -name 'hercules-*.dump' -mtime +13 -delete
```

`ops/hercules-backup.service`: `Type=oneshot`, `ExecStart=/opt/hercules/app/ops/backup-hercules.sh`. `ops/hercules-backup.timer`: `OnCalendar=*-*-* 04:20:00`, `Persistent=true`, `WantedBy=timers.target`.

- [x] **Step 2: Instalar e provar a restauração**

Copiar as duas unidades para `/etc/systemd/system`, `systemctl enable --now hercules-backup.timer`, rodar uma vez, restaurar em `hercules_teste_restauracao` e comparar a contagem de linhas de `usuarios`, `sessoes`, `series_registradas` e `corridas` com a produção. Apagar só esse banco de teste.

- [x] **Step 3: Cópia externa**

Implementar no destino escolhido, com o mesmo prazo de 14 dias. Perguntar ao Angelo se apaga as cópias manuais antigas, mostrando a lista.

Feito em 24/12: destino Google Drive do `herculesapp.fit@gmail.com`, criptografado. O script final é o de `ops/`, instalado em `/usr/local/sbin`. Falta decidir as cópias manuais antigas.

---

### Task 16: Produção, com o cadastro fechado

**PARAR e pedir o "sim" do Angelo** para cada bloco: push, merge no `master`, deploy e abertura.

- [ ] **Step 1: Antes**

Task 15 pronta e dump do dia conferido. O merge leva junto a etapa 1, que o Angelo quis validar em telefone físico antes; confirmar com ele a ordem.

- [ ] **Step 2: Configurar e publicar**

No `.env` da VPS, com backup do arquivo: `CONTA_SEGREDO` gerado lá mesmo com `openssl rand -base64 32` sem exibir, `GOOGLE_CLIENT_ID`, `SMTP_*`, `SMTP_FROM`, `CADASTRO_ABERTO=false`. Conferir por quanto tempo o nginx e o journal guardam IP: a política promete até 14 dias. O front da VPS precisa de `VITE_GOOGLE_CLIENT_ID` no build. Rodar o `deploy.sh`, que aplica a migration.

- [ ] **Step 3: Conferir**

As 8 contas continuam (`SELECT metodo, count(*) FROM usuarios GROUP BY 1` dá `usuario | 8`); o Angelo entra no site; `/privacidade` e `/excluir-conta` abrem; `POST /api/v1/cadastro` responde 403; o log não tem e-mail nem código.

- [ ] **Step 4: Abrir**

Só com backup testado, textos e fichas aprovados e entrega de e-mail provada: `CADASTRO_ABERTO=true` e reinício. Criar e excluir uma conta real pelo APK.

- [ ] **Step 5: Vault**

Atualizar ADR, README, RUNBOOK (variáveis novas, backup, como abrir e fechar o cadastro) e HANDOFF.
