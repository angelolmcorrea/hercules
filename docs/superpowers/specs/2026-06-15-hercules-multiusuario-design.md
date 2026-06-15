# Hércules — Multiusuário (contas + admin) — Design

> Spec fechada em 2026-06-15. **Reverte a decisão "single-user"** do `2026-06-14-hercules-design.md` (§1/§3). ADR no vault: `04_HERCULES/DECISOES/2026-06-15_multiusuario.md`.
> Esta fatia vem **antes** da Fatia 6 (evolução de carga).

## 1. Objetivo e escopo

Transformar o Hércules de single-user (senha única) em **multiusuário com papéis**:

- Cada pessoa tem uma conta (`usuario` + senha) e vê **somente os seus dados**.
- A conta **`angelo` é admin** e pode **cadastrar, excluir, resetar senha e promover/rebaixar** outros usuários.
- Cada usuário troca a **própria** senha.
- O catálogo de exercícios (free-exercise-db) é **compartilhado**; exercícios próprios são **privados**.

### Não-objetivos (YAGNI)
- Auto-cadastro (signup) aberto.
- E-mail / recuperação de senha por e-mail.
- Perfis públicos, social, compartilhamento de rotinas entre usuários.
- Multi-tenant além de "dono por linha".

## 2. Modelo de dados

### Tabelas novas
```sql
CREATE TABLE usuarios (
  id         TEXT PRIMARY KEY,                 -- ULID
  usuario    TEXT NOT NULL UNIQUE,             -- minúsculo, sem espaço (^[a-z0-9._-]{2,32}$)
  senha_hash TEXT NOT NULL,                    -- scrypt: "scrypt$N$r$p$saltB64$hashB64"
  admin      BOOLEAN NOT NULL DEFAULT false,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessoes_auth (
  token       TEXT PRIMARY KEY,                -- aleatório opaco (32 bytes base64url)
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em   TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_sessoes_auth_usuario ON sessoes_auth (usuario_id);
```

### `usuario_id` (FK → usuarios, ON DELETE CASCADE) adicionado em:
`rotinas`, `sessoes`, `corridas`, `perfil`, `push_subscriptions`, `pushes_agendados`, e `exercicios` (apenas próprios).

- **`exercicios`**: `usuario_id` **nullable**. `NULL` = catálogo global (`origem='catalogo'`); preenchido = exercício próprio (`origem='proprio'`) daquele usuário.
- **Tabelas-filhas** (`rotina_exercicios`, `series_registradas`, `corrida_pontos`) **não** ganham `usuario_id` — herdam o dono via FK do pai. As queries filtram pelo pai.
- **`perfil`**: deixa de ser linha única `'unico'`. Passa a ter uma linha por usuário, com `usuario_id` (UNIQUE/PK lógica). Default de id `'unico'` é removido.

## 3. Migração (uma migration, idempotente onde possível, com backfill)

Ordem dentro da migration (tudo em SQL, sem dependência de boot):
1. Criar `usuarios` e `sessoes_auth`.
2. Inserir o usuário **`angelo`** com `id` **fixo conhecido** (ex: `usr-angelo`), `admin=true` e `senha_hash` **pré-calculado e embutido** (ver nota).
3. Para cada tabela com novo dono: `ADD COLUMN usuario_id TEXT` (nullable), **backfill** `= 'usr-angelo'` nas linhas existentes:
   - `rotinas`, `sessoes`, `corridas`, `push_subscriptions`, `pushes_agendados`: todas → angelo.
   - `exercicios`: **só** `WHERE origem='proprio'` → angelo (catálogo permanece `NULL`).
   - `perfil`: a linha `'unico'` → angelo (atribui `usuario_id`), mantendo os valores.
4. Aplicar `NOT NULL` + FK `REFERENCES usuarios(id) ON DELETE CASCADE` onde couber (exceto `exercicios.usuario_id`, que segue nullable por causa do catálogo).
5. Índices: `usuario_id` nas tabelas de leitura frequente (`rotinas`, `sessoes`, `corridas`, `exercicios`).

> **Hash em SQL:** a migration roda SQL puro (`-j sql`), que não calcula scrypt. Por isso o `senha_hash` do `angelo` é **pré-calculado** (scrypt de `142536`, com a mesma função do código) e **embutido literalmente** na migration, junto de um **id fixo** (`usr-angelo`). Assim a ordem é toda em SQL — inserir `angelo` → backfill referenciando `'usr-angelo'` → aplicar `NOT NULL` — sem depender de bootstrap no boot. O hash scrypt não revela a senha; o Angelo troca depois em "Minha conta".

## 4. Autenticação e sessão

- **Hash:** `scrypt` de `node:crypto` (sem dependência nova). Formato armazenado: `scrypt$<N>$<r>$<p>$<saltB64>$<hashB64>`. Comparação em tempo constante (`timingSafeEqual`).
- **Login** (`POST /api/v1/login`, body `{ usuario, senha }`): valida; em sucesso gera token (32 bytes), grava em `sessoes_auth` com `expira_em = now()+90d`, seta cookie httpOnly opaco (`SameSite=Lax`, `Secure` em prod, `Max-Age` longo). Mantém o **rate-limit por IP** atual.
- **Resolução de sessão:** hook global lê o cookie → busca `sessoes_auth` válida (não expirada) → carrega `req.usuario = { id, usuario, admin }`. Sem cookie/sessão válida → 401 (libera só SPA/assets/mídia, `/login`, `/auth/check`).
- **Logout** (`POST /api/v1/logout`): apaga a sessão do token atual.
- **Invalidação:** trocar a senha e excluir usuário apagam as `sessoes_auth` do usuário (derruba sessões abertas).
- **`GET /api/v1/auth/check`**: 200 `{ usuario, admin }` se logado; 401 senão.

## 5. Isolamento (transversal)

Toda query de dados passa a escopar por `req.usuario.id`:

| Domínio | Como filtra |
|---|---|
| rotinas / rotina_exercicios | `rotinas.usuario_id = $u` (filhas via join no pai) |
| sessoes / series_registradas | `sessoes.usuario_id = $u` |
| corridas / corrida_pontos | `corridas.usuario_id = $u` |
| exercicios (listar/buscar) | `usuario_id = $u OR usuario_id IS NULL` (próprios + catálogo) |
| exercicios próprios (criar/editar/excluir) | exige `usuario_id = $u` (não mexe no catálogo nem no de outro) |
| perfil | linha do `usuario_id = $u` |
| push_subscriptions / pushes_agendados | `usuario_id = $u` |

Operações por `:id` (ex: `PATCH /series/:id`, `DELETE /corridas/:id`) validam que o recurso pertence ao usuário (via join até o dono) antes de agir; senão 404.

## 6. Endpoints

**Conta (qualquer usuário logado):**
- `POST /api/v1/login` `{usuario, senha}` → 204 + cookie.
- `POST /api/v1/logout` → 204.
- `GET /api/v1/auth/check` → `{usuario, admin}` | 401.
- `POST /api/v1/conta/senha` `{senhaAtual, senhaNova}` → 204 (valida a atual; invalida outras sessões).

**Admin (`req.usuario.admin`):**
- `GET /api/v1/usuarios` → lista `{id, usuario, admin, criadoEm}`.
- `POST /api/v1/usuarios` `{usuario, senha, admin?}` → cria.
- `DELETE /api/v1/usuarios/:id` → exclui (cascade nos dados).
- `POST /api/v1/usuarios/:id/senha` `{senhaNova}` → reset.
- `PATCH /api/v1/usuarios/:id` `{admin}` → promove/rebaixa.

**Regras de proteção (422/409):** não excluir a si mesmo; não excluir nem rebaixar o **último admin**; `usuario` único e no formato válido.

## 7. Senha inicial do admin / `APP_SENHA`

- A senha inicial do `angelo` é **`142536`** — o mesmo valor do `APP_SENHA` atual, gravado como **hash scrypt embutido na migration** (§3). Vale em dev e em produção: login `angelo` / `142536`. O Angelo troca depois em "Minha conta".
- A variável `APP_SENHA` **deixa de ter função** (a auth não usa mais senha única) e pode ser removida do `.env` após o deploy. A senha de cada conta vive em `usuarios.senha_hash`.

## 8. Frontend

- **Login** (`LoginGate` atual): passa a pedir **usuário + senha**.
- **Contexto de usuário:** `auth/check` alimenta um estado global (Zustand ou query) com `{usuario, admin}`; usado pra rotear e pra mostrar/ocultar a área de admin.
- **Mais:**
  - "Minha conta" (todos): trocar senha + **Sair** (logout).
  - "Usuários" (somente admin): listar, criar (usuario+senha+admin?), excluir, resetar senha, promover/rebaixar. Reusa o padrão de telas/painéis já existente.
- Ao deslogar/expirar, volta pro login. As filas locais (sessão/corrida em localStorage) seguem por dispositivo; não há vazamento entre usuários porque os dados vêm sempre escopados do backend.

## 9. Testes

- **Unit:** hash scrypt (gera/valida; senha errada falha; timing-safe).
- **Smoke auth:** login ok/erro; rate-limit; cookie; `auth/check`; logout; expiração; trocar senha invalida sessões.
- **Smoke isolamento (crítico):** usuário A cria rotina/sessão/corrida/exercício próprio; usuário B **não** lista, **não** lê por id, **não** edita/exclui (404); ambos veem o catálogo.
- **Smoke admin:** criar/listar/excluir/reset/promover; proteção do último admin e do auto-delete.
- **Regressão:** smokes existentes adaptados pra autenticar como `angelo` e continuar verdes.
- **Build de produção:** validar `node dist/server.js` sobe (lição da Fatia 5: smokes via tsx não pegam erro de bundle).

## 10. Riscos e mitigação

- **Transversalidade:** o isolamento toca quase todos os `db/*.ts` e `routes/*.ts`. Risco de esquecer um filtro → vazamento entre usuários. Mitiga: smoke de isolamento cobrindo cada domínio; revisar rota por rota.
- **Migração destrutiva:** backfill atribui tudo ao angelo. Risco se houver lixo de teste. Mitiga: rodar em dev primeiro, conferir contagens; backup do Postgres da VM antes do deploy (consta como pendência de operação).
- **Lockout:** errar o bootstrap do admin trancaria o app. Mitiga: bootstrap idempotente no boot + senha de dev documentada; testar login do angelo logo após a migration.
- **`exercicios.usuario_id` nullable** convive com o catálogo global — cuidado nas queries de criar/editar próprios pra nunca tocar linhas `NULL`.
