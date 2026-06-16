# Offline — Etapa 2: iniciar treino do zero sem rede — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir iniciar um treino do zero 100% offline — sessão montada localmente, persistida, treinável — e sincronizada com o servidor (de forma idempotente) quando a rede voltar.

**Architecture:** Extrai a regra "quantas séries e com que carga" para uma função pura compartilhada (`montarSeriesDaFicha`), usada pelo backend (online) e pelo cliente (offline). Offline, o cliente cria a `SessaoExecucao` local (localStorage), enfileira a **criação** na fila de salvamento e treina normal (PATCHes/concluir já cobertos pela Etapa 1). Ao voltar a rede, a fila envia **criar → PATCHes → concluir**, nessa ordem; a criação usa `PUT /sessoes/:id` idempotente. A carga pré-preenchida offline vem de um novo `GET /cargas-recentes`, cacheado pelo Service Worker da Etapa 1.

**Tech Stack:** Fastify + `pg` (sem ORM, SQL direto), React + Vite + @tanstack/react-query, `@hercules/shared` (TS consumido direto, sem build de JS), vite-plugin-pwa/workbox. Testes: funções puras via `node:test`/`tsx`; integração via smoke scripts com `app.inject` (`tsx`). IDs: `randomUUID` (back) / `ulid` via `novoId()` (front).

**Convenções de teste (confirmadas no repo):**
- Função pura → arquivo `*.test.ts` com `node:test`, rodado por `npx tsx <arquivo>`.
- Script de teste do front → `apps/web/scripts/test-*.ts` com helper `t()`/`assert`, rodado por `npx tsx` e exposto como `test:*` no `package.json`.
- Smoke de API → `apps/api/scripts/smoke-*.ts` que sobe `buildApp()` e usa `app.inject(...)`, exposto como `smoke:*`.

**Premissa de UX (spec §7):** treinar offline exige ter aberto a ficha **online ao menos uma vez** (pra o SW cachear `GET /rotinas/:id` e `GET /cargas-recentes`). Sem cache, o app avisa.

---

## File Structure

**Criar:**
- `packages/shared/src/sessao-montagem.ts` — função pura `montarSeriesDaFicha`, tipos `SerieMontada`, `MontarExercicio`, `SincronizarSessaoInput`.
- `packages/shared/src/sessao-montagem.test.ts` — testes da função pura.
- `apps/web/src/features/sessao/sessao-local.ts` — sessão ativa local (localStorage), `montarSessaoLocal` (pura), `iniciarSessaoOffline`.
- `apps/web/scripts/test-sessao-local.ts` — testes de `montarSessaoLocal`/persistência.
- `apps/api/scripts/smoke-offline.ts` — smoke do `GET /cargas-recentes` e `PUT /sessoes/:id` (idempotência).

**Modificar:**
- `packages/shared/src/index.ts` — exportar o novo módulo.
- `apps/api/src/db/sessoes.ts` — `iniciarOuRetomar` e `criarConcluida` passam a montar via `montarSeriesDaFicha`; novas funções `cargasRecentes` e `sincronizar`.
- `apps/api/src/routes/sessoes.ts` — novas rotas `GET /api/v1/cargas-recentes` e `PUT /api/v1/sessoes/:id`.
- `apps/web/src/features/sessao/sessao.api.ts` — `sincronizarSessao`, `buscarCargasRecentes`, e fallback local em `buscarSessao`/`buscarSessaoAtiva`/`descartarSessao`.
- `apps/web/src/features/sessao/fila-salvamento.ts` — pendente `criar` na fila persistida + helpers.
- `apps/web/src/features/sessao/useFilaSalvamento.ts` — processa `criar` antes de séries/concluir.
- `apps/web/src/routes/SessaoPage.tsx` — passa a dep `sincronizarSessao` à fila.
- `apps/web/src/routes/RotinaEditorPage.tsx` — caminho duplo online/offline + query de cargas.
- `apps/web/package.json` / `apps/api/package.json` — novos scripts de teste/smoke.

---

## Task 1: Função pura `montarSeriesDaFicha` (shared)

**Files:**
- Create: `packages/shared/src/sessao-montagem.ts`
- Test: `packages/shared/src/sessao-montagem.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `packages/shared/src/sessao-montagem.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarSeriesDaFicha, type MontarExercicio } from "./sessao-montagem.js";

const exs: MontarExercicio[] = [
  { id: "re1", exercicioId: "ex1", exercicio: { nome: "Supino" }, posicao: 0, seriesAlvo: 2, repsAlvo: "8-10", pesoAlvo: 40 },
  { id: "re2", exercicioId: "ex2", exercicio: { nome: "Agacho" }, posicao: 1, seriesAlvo: null, repsAlvo: null, pesoAlvo: null },
];

function idSeq(): () => string {
  let n = 0;
  return () => `id${++n}`;
}

test("nº de séries: usa seriesAlvo; default 3 quando null/<=0", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re1").length, 2);
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re2").length, 3);
});

test("num_serie é sequencial por exercício a partir de 1", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re1").map((x) => x.numSerie), [1, 2]);
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re2").map((x) => x.numSerie), [1, 2, 3]);
});

test("peso: cargas[i] tem prioridade; senão pesoAlvo; senão null", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [42, 44] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [42, 44]);
  const re2 = s.filter((x) => x.rotinaExercicioId === "re2");
  assert.deepEqual(re2.map((x) => x.peso), [null, null, null]); // sem carga e sem pesoAlvo
});

test("peso: falta carga numa série cai no pesoAlvo", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [42] }, idSeq()); // só a 1ª série tem carga
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [42, 40]); // 2ª cai no pesoAlvo 40
});

test("ids vêm do novoId injetado; repsAlvo/exercicioNome/posicaoEx preenchidos", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.map((x) => x.id), ["id1", "id2", "id3", "id4", "id5"]);
  assert.equal(s[0]!.repsAlvo, "8-10");
  assert.equal(s[2]!.repsAlvo, ""); // re2 tinha repsAlvo null -> ""
  assert.equal(s[0]!.exercicioNome, "Supino");
  assert.equal(s[2]!.posicaoEx, 1);
});

console.log("sessao-montagem: testes definidos");
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/shared && npx tsx src/sessao-montagem.test.ts`
Expected: FAIL — `Cannot find module './sessao-montagem.js'`.

- [ ] **Step 3: Implementar a função pura**

Create `packages/shared/src/sessao-montagem.ts`:

```ts
// Montagem das séries de uma sessão a partir da ficha. Função PURA, compartilhada
// entre o backend (online, ao iniciar/registrar treino) e o cliente (offline).
// Mantém UMA regra de "quantas séries e com que carga", evitando divergência.

export interface MontarExercicio {
  id: string; // rotina_exercicio_id
  exercicioId: string;
  exercicio: { nome: string };
  posicao: number;
  seriesAlvo: number | null;
  repsAlvo: string | null;
  pesoAlvo: number | null;
}

export interface SerieMontada {
  id: string;
  rotinaExercicioId: string;
  exercicioId: string;
  exercicioNome: string;
  posicaoEx: number;
  numSerie: number;
  repsAlvo: string;
  peso: number | null;
}

/**
 * @param exercicios exercícios da ficha (ordem já definida por `posicao`).
 * @param cargas exercicioId -> última carga por série (sem aquecimento).
 * @param novoId gerador de id (randomUUID no back, ulid no front).
 */
export function montarSeriesDaFicha(
  exercicios: MontarExercicio[],
  cargas: Record<string, number[]>,
  novoId: () => string,
): SerieMontada[] {
  const series: SerieMontada[] = [];
  for (const re of exercicios) {
    const n = re.seriesAlvo && re.seriesAlvo > 0 ? re.seriesAlvo : 3;
    const pesos = cargas[re.exercicioId] ?? [];
    for (let i = 0; i < n; i++) {
      series.push({
        id: novoId(),
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        exercicioNome: re.exercicio.nome,
        posicaoEx: re.posicao,
        numSerie: i + 1,
        repsAlvo: re.repsAlvo ?? "",
        peso: pesos[i] ?? re.pesoAlvo ?? null,
      });
    }
  }
  return series;
}

// DTO do PUT /sessoes/:id (sincronização da criação offline).
export interface SincronizarSessaoInput {
  rotinaId: string;
  rotinaNome: string;
  series: SerieMontada[];
}
```

- [ ] **Step 4: Exportar do índice do shared**

Modify `packages/shared/src/index.ts` — adicionar logo após a linha `export * from "./corrida.js";` (linha 5):

```ts
// Montagem de séries da sessão (fatia offline etapa 2): regra pura compartilhada back/front.
export * from "./sessao-montagem.js";
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/shared && npx tsx src/sessao-montagem.test.ts`
Expected: PASS — 5 testes verdes, sem falha.

- [ ] **Step 6: Typecheck do shared**

Run: `cd packages/shared && npm run typecheck`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/sessao-montagem.ts packages/shared/src/sessao-montagem.test.ts packages/shared/src/index.ts
git commit -m "feat(shared): montarSeriesDaFicha pura para montagem de sessão (offline etapa 2)"
```

---

## Task 2: Backend usa `montarSeriesDaFicha` (refactor sem mudar comportamento online)

**Files:**
- Modify: `apps/api/src/db/sessoes.ts` (funções `iniciarOuRetomar` ~178-223 e `criarConcluida` ~228-262)

**Risco (spec §9):** o online não pode mudar — o `smoke:sessao` é a rede de segurança.

- [ ] **Step 1: Importar a função pura**

Modify `apps/api/src/db/sessoes.ts` — no topo, junto aos imports existentes, adicionar:

```ts
import { montarSeriesDaFicha } from "@hercules/shared";
```

- [ ] **Step 2: Trocar o loop de inserção em `iniciarOuRetomar`**

Em `iniciarOuRetomar`, substituir o bloco que hoje faz `for (const re of rotina.exercicios) { const n = ...; for (let i...) { INSERT ... } }` (dentro do `try` da transação, após o `INSERT INTO sessoes`) por:

```ts
    const series = montarSeriesDaFicha(
      rotina.exercicios.map((re) => ({
        id: re.id,
        exercicioId: re.exercicioId,
        exercicio: { nome: re.exercicio.nome },
        posicao: re.posicao,
        seriesAlvo: re.seriesAlvo,
        repsAlvo: re.repsAlvo,
        pesoAlvo: re.pesoAlvo,
      })),
      Object.fromEntries(ultima),
      randomUUID,
    );
    for (const s of series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [s.id, sessaoId, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso],
      );
    }
```

(`ultima` é o `Map<string, number[]>` já calculado por `ultimaVezVarios` logo acima na função; `Object.fromEntries` o converte no `Record` esperado.)

- [ ] **Step 3: Trocar o loop de inserção em `criarConcluida`**

Em `criarConcluida`, substituir o `for ... for ... INSERT` (que insere com `concluida = true`) por:

```ts
    const series = montarSeriesDaFicha(
      rotina.exercicios.map((re) => ({
        id: re.id,
        exercicioId: re.exercicioId,
        exercicio: { nome: re.exercicio.nome },
        posicao: re.posicao,
        seriesAlvo: re.seriesAlvo,
        repsAlvo: re.repsAlvo,
        pesoAlvo: re.pesoAlvo,
      })),
      Object.fromEntries(ultima),
      randomUUID,
    );
    for (const s of series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso, concluida)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)`,
        [s.id, id, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso],
      );
    }
```

(Aqui o id da sessão é `id`, não `sessaoId` — manter a variável local existente da função.)

- [ ] **Step 4: Typecheck da API**

Run: `cd apps/api && npm run typecheck`
Expected: sem erros.

- [ ] **Step 5: Rodar o smoke de sessão (paridade do online)**

Run: `cd apps/api && npm run smoke:sessao`
Expected: `TODOS OS CHECKS PASSARAM` — em especial "gerou 3 séries", pré-preenchimento de carga e retomar continuam verdes.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/db/sessoes.ts
git commit -m "refactor(api): montar séries da sessão via shared montarSeriesDaFicha (paridade online)"
```

---

## Task 3: Backend `GET /api/v1/cargas-recentes`

**Files:**
- Modify: `apps/api/src/db/sessoes.ts` (nova função exportada `cargasRecentes`)
- Modify: `apps/api/src/routes/sessoes.ts` (nova rota)
- Create: `apps/api/scripts/smoke-offline.ts` (parte 1: cargas-recentes)
- Modify: `apps/api/package.json` (script `smoke:offline`)

- [ ] **Step 1: Implementar `cargasRecentes` no db**

Modify `apps/api/src/db/sessoes.ts` — adicionar função exportada (perto de `ultimaVezVarios`):

```ts
// Última carga (sem aquecimento) por exercício, considerando todas as fichas do usuário.
// Reusa ultimaVezVarios. Serve ao cliente pra pré-preencher a sessão criada offline.
export async function cargasRecentes(usuarioId: string): Promise<Record<string, number[]>> {
  const { rows } = await db().query<{ exercicio_id: string }>(
    `SELECT DISTINCT re.exercicio_id
       FROM rotina_exercicios re
       JOIN rotinas r ON r.id = re.rotina_id
      WHERE r.usuario_id = $1 AND r.deleted_at IS NULL`,
    [usuarioId],
  );
  const mapa = await ultimaVezVarios(usuarioId, rows.map((r) => r.exercicio_id));
  return Object.fromEntries(mapa);
}
```

- [ ] **Step 2: Registrar a rota**

Modify `apps/api/src/routes/sessoes.ts` — dentro de `sessoesRoutes`, adicionar (depois do `GET /api/v1/sessoes`):

```ts
  // GET /api/v1/cargas-recentes — última carga por exercício (todas as fichas) p/ montar sessão offline
  app.get("/api/v1/cargas-recentes", async (req) => sessoesDb.cargasRecentes(req.usuario!.id));
```

- [ ] **Step 3: Escrever o smoke (ver falhar primeiro)**

Create `apps/api/scripts/smoke-offline.ts` (modele o cabeçalho/login pelo `smoke-sessao.ts` existente — mesma forma de subir o app, logar e pegar o cookie):

```ts
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : extra ?? "");
  if (!ok) falhas++;
}

const app = buildApp();
await app.ready();

// login (ajuste usuario/senha conforme smoke-sessao.ts)
const login = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
const cookie = String(login.headers["set-cookie"]).split(";")[0]!;

// cria ficha + 1 exercício + sessão concluída pra ter "última carga"
const novo = () => crypto.randomUUID();
const rid = novo();
await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rid, nome: "Smoke Offline" } });
// pega um exercício do catálogo
const exs = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as { id: string }[];
const exId = exs[0]!.id;
const reId = novo();
await app.inject({ method: "POST", url: `/api/v1/rotinas/${rid}/exercicios`, headers: { cookie }, payload: { id: reId, exercicioId: exId, seriesAlvo: 2, pesoAlvo: 30 } });

// cria treino concluído no histórico com carga conhecida
const sidHist = novo();
await app.inject({ method: "POST", url: "/api/v1/sessoes/historico", headers: { cookie }, payload: { id: sidHist, rotinaId: rid, data: new Date().toISOString() } });
// registra peso nas séries do treino concluído
const det = (await app.inject({ method: "GET", url: `/api/v1/sessoes/${sidHist}`, headers: { cookie } })).json() as { exercicios: { series: { id: string }[] }[] };
for (const s of det.exercicios[0]!.series) {
  await app.inject({ method: "PATCH", url: `/api/v1/series/${s.id}`, headers: { cookie }, payload: { peso: 55, reps: 8, concluida: true } });
}

// === GET /cargas-recentes ===
const cr = await app.inject({ method: "GET", url: "/api/v1/cargas-recentes", headers: { cookie } });
check("cargas-recentes => 200", cr.statusCode === 200, cr.statusCode);
const mapa = cr.json() as Record<string, number[]>;
check("cargas-recentes traz o exercício com a carga registrada", (mapa[exId]?.[0] ?? 0) === 55, mapa[exId]);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool.end();
process.exit(falhas === 0 ? 0 : 1);
```

> Nota: confirme os caminhos de import (`../src/app.js`, `../src/db/pool.js`), o nome do export do pool e o usuario/senha de teste **abrindo o `smoke-sessao.ts`** e copiando exatamente o que ele usa (login, criação de rotina/exercício). Ajuste os payloads se a rota de criar exercício na rotina diferir.

- [ ] **Step 4: Adicionar o script e rodar**

Modify `apps/api/package.json` — em `scripts`, adicionar:

```json
    "smoke:offline": "tsx scripts/smoke-offline.ts",
```

Run: `cd apps/api && npm run smoke:offline`
Expected: `TODOS OS CHECKS PASSARAM` (2 checks de cargas-recentes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/db/sessoes.ts apps/api/src/routes/sessoes.ts apps/api/scripts/smoke-offline.ts apps/api/package.json
git commit -m "feat(api): GET /cargas-recentes (última carga por exercício) p/ montagem offline"
```

---

## Task 4: Backend `PUT /api/v1/sessoes/:id` (sincronização idempotente)

**Files:**
- Modify: `apps/api/src/db/sessoes.ts` (nova função `sincronizar`)
- Modify: `apps/api/src/routes/sessoes.ts` (nova rota)
- Modify: `apps/api/scripts/smoke-offline.ts` (parte 2: idempotência)

- [ ] **Step 1: Implementar `sincronizar` no db**

Modify `apps/api/src/db/sessoes.ts` — adicionar (perto de `iniciarOuRetomar`). Importar o tipo:

```ts
import { montarSeriesDaFicha, type SincronizarSessaoInput } from "@hercules/shared";
```

```ts
// Sincroniza uma sessão criada offline. Idempotente: se :id já existe (do usuário),
// retorna sem duplicar — torna o retry da fila seguro. Senão, descarta outra
// em_andamento (como iniciarOuRetomar) e insere a sessão + séries com os IDS RECEBIDOS.
export async function sincronizar(
  usuarioId: string,
  id: string,
  input: SincronizarSessaoInput,
): Promise<SessaoExecucao | null> {
  const existente = await buscarSessaoRow(usuarioId, id);
  if (existente) return montarSessao(usuarioId, existente);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM sessoes WHERE status = 'em_andamento' AND usuario_id = $1`, [usuarioId]);
    await client.query(
      `INSERT INTO sessoes (id, usuario_id, rotina_id, rotina_nome) VALUES ($1, $2, $3, $4)`,
      [id, usuarioId, input.rotinaId, input.rotinaNome],
    );
    for (const s of input.series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [s.id, id, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const row = await buscarSessaoRow(usuarioId, id);
  return row ? montarSessao(usuarioId, row) : null;
}
```

> `buscarSessaoRow`, `montarSessao` e `db` já existem no arquivo (privados/locais). `montarSeriesDaFicha` não é usada aqui (o cliente já mandou as séries prontas), mas o import do tipo `SincronizarSessaoInput` é necessário — pode unir ao import já adicionado na Task 2.

- [ ] **Step 2: Registrar a rota**

Modify `apps/api/src/routes/sessoes.ts` — importar o tipo no topo:

```ts
import type { SincronizarSessaoInput } from "@hercules/shared";
```

E dentro de `sessoesRoutes`, após o `GET /api/v1/sessoes/:id`:

```ts
  // PUT /api/v1/sessoes/:id — sincroniza sessão criada offline (idempotente)
  app.put("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<SincronizarSessaoInput>;
    if (!body?.rotinaId || !body.rotinaNome || !Array.isArray(body.series)) {
      return reply.code(400).send({ error: "rotinaId, rotinaNome e series são obrigatórios" });
    }
    const s = await sessoesDb.sincronizar(req.usuario!.id, id, body as SincronizarSessaoInput);
    if (!s) return reply.code(404).send({ error: "não foi possível sincronizar" });
    return s;
  });
```

- [ ] **Step 3: Estender o smoke (idempotência) — ver falhar**

Modify `apps/api/scripts/smoke-offline.ts` — antes do bloco final (`console.log(falhas...`), inserir:

```ts
// === PUT /sessoes/:id (sincronização idempotente) ===
const sid = novo();
const serie = {
  id: novo(),
  rotinaExercicioId: reId,
  exercicioId: exId,
  exercicioNome: "x",
  posicaoEx: 0,
  numSerie: 1,
  repsAlvo: "8",
  peso: 60,
};
const put1 = await app.inject({
  method: "PUT",
  url: `/api/v1/sessoes/${sid}`,
  headers: { cookie },
  payload: { rotinaId: rid, rotinaNome: "Smoke Offline", series: [serie] },
});
check("PUT /sessoes/:id => 200", put1.statusCode === 200, put1.statusCode);
const s1 = put1.json() as { id: string; exercicios: { series: { id: string; peso: number | null }[] }[] };
check("sessão sincronizada usa o id enviado", s1.id === sid, s1.id);
check("série usa o id e a carga enviados", s1.exercicios[0]?.series[0]?.id === serie.id && s1.exercicios[0]?.series[0]?.peso === 60);

// 2º PUT idêntico: não duplica (idempotente)
const put2 = await app.inject({
  method: "PUT",
  url: `/api/v1/sessoes/${sid}`,
  headers: { cookie },
  payload: { rotinaId: rid, rotinaNome: "Smoke Offline", series: [serie] },
});
check("2º PUT => 200 (idempotente)", put2.statusCode === 200, put2.statusCode);
const s2 = put2.json() as { exercicios: { series: unknown[] }[] };
check("2º PUT não duplica séries", s2.exercicios[0]?.series.length === 1, s2.exercicios[0]?.series.length);

// descarta a em_andamento criada (limpa estado pro próximo run)
await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sid}`, headers: { cookie } });
```

- [ ] **Step 4: Rodar o smoke**

Run: `cd apps/api && npm run smoke:offline`
Expected: `TODOS OS CHECKS PASSARAM` (cargas-recentes + PUT + idempotência).

- [ ] **Step 5: Não quebrou o resto**

Run: `cd apps/api && npm run smoke:sessao && npm run typecheck`
Expected: ambos verdes.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/db/sessoes.ts apps/api/src/routes/sessoes.ts apps/api/scripts/smoke-offline.ts
git commit -m "feat(api): PUT /sessoes/:id idempotente para sincronizar sessão offline"
```

---

## Task 5: Cliente — funções de API (`sincronizarSessao`, `buscarCargasRecentes`)

**Files:**
- Modify: `apps/web/src/features/sessao/sessao.api.ts`

(Apenas as duas novas funções aqui; o fallback local de `buscarSessao`/`buscarSessaoAtiva` vem na Task 9, depois que `sessao-local.ts` existir.)

- [ ] **Step 1: Adicionar as funções**

Modify `apps/web/src/features/sessao/sessao.api.ts` — ajustar o import de tipos e adicionar as funções:

```ts
import type { ResumoTreino, SessaoExecucao, SessaoConcluida, SincronizarSessaoInput } from "@hercules/shared";
```

```ts
export const sincronizarSessao = (id: string, input: SincronizarSessaoInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "PUT", body: input });

export const buscarCargasRecentes = (): Promise<Record<string, number[]>> =>
  apiFetch("/api/v1/cargas-recentes");
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && npm run typecheck`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/sessao/sessao.api.ts
git commit -m "feat(web): sincronizarSessao (PUT) e buscarCargasRecentes na API de sessão"
```

---

## Task 6: Cliente — sessão ativa local + montagem offline

**Files:**
- Create: `apps/web/src/features/sessao/sessao-local.ts`
- Create: `apps/web/scripts/test-sessao-local.ts`
- Modify: `apps/web/package.json` (script `test:sessao-local`)

> Depende de `enfileirarCriacao`/`limparCriacao` (Task 7). Ordem recomendada: faça a Task 7 antes da 6, OU implemente a Task 6 deixando as duas chamadas e conclua a 7 antes de rodar o typecheck. O plano abaixo assume que a Task 7 já forneceu esses helpers em `fila-salvamento.ts`.

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/scripts/test-sessao-local.ts`:

```ts
// Testa a montagem local (pura) da sessão offline. Roda com tsx.
import assert from "node:assert/strict";
import type { RotinaDetalhe } from "@hercules/shared";
import { montarSessaoLocal } from "../src/features/sessao/sessao-local.ts";
import { montarSeriesDaFicha } from "@hercules/shared";

let ok = 0;
function t(nome: string, fn: () => void): void {
  try { fn(); ok++; console.log("OK  ", nome); }
  catch (e) { console.log("FALHA", nome, (e as Error).message); process.exitCode = 1; }
}

const rotina = {
  id: "r1", nome: "Peito", posicao: 0, diasSemana: [1], criadoEm: "", atualizadoEm: "",
  exercicios: [
    {
      id: "re1", rotinaId: "r1", exercicioId: "ex1", posicao: 0,
      seriesAlvo: 2, repsAlvo: "8", descansoSeg: 120, pesoAlvo: 40,
      exercicio: { id: "ex1", nome: "Supino", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 60, origem: "catalogo", criadoEm: "" },
    },
  ],
} satisfies RotinaDetalhe;

let n = 0;
const novo = () => `id${++n}`;

t("monta SessaoExecucao com status em_andamento e o id dado", () => {
  const series = montarSeriesDaFicha(rotina.exercicios.map((re) => ({ id: re.id, exercicioId: re.exercicioId, exercicio: { nome: re.exercicio.nome }, posicao: re.posicao, seriesAlvo: re.seriesAlvo, repsAlvo: re.repsAlvo, pesoAlvo: re.pesoAlvo })), { ex1: [42, 44] }, novo);
  const s = montarSessaoLocal("sess1", rotina, series, { ex1: [42, 44] });
  assert.equal(s.id, "sess1");
  assert.equal(s.status, "em_andamento");
  assert.equal(s.rotinaId, "r1");
  assert.equal(s.rotinaNome, "Peito");
  assert.equal(s.exercicios.length, 1);
});

t("descansoSeg usa o do vínculo; ultimaVez vem das cargas; séries mapeadas", () => {
  const series = montarSeriesDaFicha(rotina.exercicios.map((re) => ({ id: re.id, exercicioId: re.exercicioId, exercicio: { nome: re.exercicio.nome }, posicao: re.posicao, seriesAlvo: re.seriesAlvo, repsAlvo: re.repsAlvo, pesoAlvo: re.pesoAlvo })), { ex1: [42, 44] }, novo);
  const ex = montarSessaoLocal("sess1", rotina, series, { ex1: [42, 44] }).exercicios[0]!;
  assert.equal(ex.descansoSeg, 120);
  assert.deepEqual(ex.ultimaVez, [42, 44]);
  assert.equal(ex.series.length, 2);
  assert.equal(ex.series[0]!.concluida, false);
  assert.equal(ex.series[0]!.peso, 42);
  assert.equal(ex.series[0]!.reps, null);
});

console.log(`\n${ok} testes OK`);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx tsx scripts/test-sessao-local.ts`
Expected: FAIL — módulo `sessao-local.ts` não existe.

- [ ] **Step 3: Implementar `sessao-local.ts`**

Create `apps/web/src/features/sessao/sessao-local.ts`:

```ts
import type { RotinaDetalhe, SessaoExecucao, ExercicioSessao, SerieRegistrada } from "@hercules/shared";
import { montarSeriesDaFicha, type SerieMontada } from "@hercules/shared";
import { novoId } from "../../lib/id.ts";
import { enfileirarCriacao } from "./fila-salvamento.ts";

const CHAVE = "hercules.sessao-local";
const DESCANSO_PADRAO_SEG = 90; // espelha o backend (db/sessoes.ts)

interface SessaoLocalPersistida {
  sessao: SessaoExecucao;
  sincronizada: boolean;
}

export function salvarLocal(sessao: SessaoExecucao, sincronizada: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ sessao, sincronizada } satisfies SessaoLocalPersistida));
  } catch {
    /* quota/privado: ignora */
  }
}

export function carregarLocal(): SessaoLocalPersistida | null {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE) : null;
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SessaoLocalPersistida>;
    return p.sessao ? { sessao: p.sessao as SessaoExecucao, sincronizada: p.sincronizada ?? false } : null;
  } catch {
    return null;
  }
}

export function marcarSincronizada(): void {
  const atual = carregarLocal();
  if (atual) salvarLocal(atual.sessao, true);
}

export function limparLocal(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(CHAVE);
}

function toSerieRegistrada(s: SerieMontada): SerieRegistrada {
  return { id: s.id, numSerie: s.numSerie, repsAlvo: s.repsAlvo, reps: null, peso: s.peso, rpe: null, aquecimento: false, concluida: false };
}

// PURA: monta a SessaoExecucao local a partir da ficha + séries já montadas.
// Espelha o `montarSessao` do backend (agrupa por rotina_exercicio_id, ultimaVez = cargas).
export function montarSessaoLocal(
  id: string,
  rotina: RotinaDetalhe,
  series: SerieMontada[],
  cargas: Record<string, number[]>,
): SessaoExecucao {
  const exercicios: ExercicioSessao[] = rotina.exercicios.map((re) => ({
    rotinaExercicioId: re.id,
    exercicioId: re.exercicioId,
    descansoSeg: re.descansoSeg ?? re.exercicio.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
    exercicio: re.exercicio,
    series: series.filter((s) => s.rotinaExercicioId === re.id).map(toSerieRegistrada),
    ultimaVez: cargas[re.exercicioId] ?? [],
  }));
  return {
    id,
    rotinaId: rotina.id,
    rotinaNome: rotina.nome,
    status: "em_andamento",
    iniciadaEm: new Date().toISOString(),
    exercicios,
  };
}

// Cria a sessão localmente, persiste como ativa (não sincronizada) e enfileira a criação.
export function iniciarSessaoOffline(rotina: RotinaDetalhe, cargas: Record<string, number[]>): SessaoExecucao {
  const id = novoId();
  const series = montarSeriesDaFicha(
    rotina.exercicios.map((re) => ({
      id: re.id,
      exercicioId: re.exercicioId,
      exercicio: { nome: re.exercicio.nome },
      posicao: re.posicao,
      seriesAlvo: re.seriesAlvo,
      repsAlvo: re.repsAlvo,
      pesoAlvo: re.pesoAlvo,
    })),
    cargas,
    novoId,
  );
  const sessao = montarSessaoLocal(id, rotina, series, cargas);
  salvarLocal(sessao, false);
  enfileirarCriacao(id, { rotinaId: rotina.id, rotinaNome: rotina.nome, series });
  return sessao;
}
```

- [ ] **Step 4: Adicionar o script e rodar até passar**

Modify `apps/web/package.json` — em `scripts`, adicionar:

```json
    "test:sessao-local": "tsx scripts/test-sessao-local.ts",
```

Run: `cd apps/web && npx tsx scripts/test-sessao-local.ts`
Expected: PASS — `2 testes OK`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/sessao/sessao-local.ts apps/web/scripts/test-sessao-local.ts apps/web/package.json
git commit -m "feat(web): sessão ativa local + montagem offline (iniciarSessaoOffline)"
```

---

## Task 7: Cliente — pendente `criar` na fila de salvamento

**Files:**
- Modify: `apps/web/src/features/sessao/fila-salvamento.ts`
- Modify: `apps/web/scripts/test-fila.ts` (novos casos)

- [ ] **Step 1: Adicionar testes do novo pendente (ver falhar)**

Modify `apps/web/scripts/test-fila.ts` — ajustar o import e acrescentar casos no fim (antes do `console.log` final):

```ts
import { backoffMs, carregar, ehRetentavel, enfileirarCriacao, limparCriacao, limpar, mesclar, patchIgual, type SeriePatch } from "../src/features/sessao/fila-salvamento.ts";
```

```ts
t("enfileirarCriacao/limparCriacao persistem e limpam o pendente criar", () => {
  // localStorage stub mínimo (script roda em node, sem DOM)
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: () => null,
    length: 0,
  } as Storage;

  limpar();
  const input = { rotinaId: "r1", rotinaNome: "Peito", series: [] };
  enfileirarCriacao("sess1", input);
  assert.deepEqual(carregar().criar, { id: "sess1", input });

  limparCriacao();
  assert.equal(carregar().criar, null);
});
```

> O `test-fila.ts` roda em Node puro; o stub de `localStorage` acima é necessário porque `carregar`/`enfileirarCriacao` tocam `localStorage`. Os testes pré-existentes (backoff, mesclar etc.) não dependem dele e continuam válidos.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx tsx scripts/test-fila.ts`
Expected: FAIL — `enfileirarCriacao`/`limparCriacao` não exportados; `carregar().criar` indefinido.

- [ ] **Step 3: Estender `fila-salvamento.ts`**

Modify `apps/web/src/features/sessao/fila-salvamento.ts`:

(a) Importar o tipo no topo:

```ts
import type { SincronizarSessaoInput } from "@hercules/shared";
```

(b) Adicionar o tipo do pendente e estender `FilaPersistida`:

```ts
export interface CriarPend {
  id: string;
  input: SincronizarSessaoInput;
}

export interface FilaPersistida {
  criar: CriarPend | null;
  series: Record<string, SeriePatch>;
  concluir: string | null;
}
```

(c) Atualizar `carregar` pra incluir `criar`:

```ts
export function carregar(): FilaPersistida {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE) : null;
    if (!raw) return { criar: null, series: {}, concluir: null };
    const p = JSON.parse(raw) as Partial<FilaPersistida>;
    return { criar: p.criar ?? null, series: p.series ?? {}, concluir: p.concluir ?? null };
  } catch {
    return { criar: null, series: {}, concluir: null };
  }
}
```

(d) Trocar a assinatura de `salvar` pra carregar também o `criar` (mantém persistência completa). Substituir a função `salvar` atual por:

```ts
export function salvar(criar: CriarPend | null, series: Map<string, SeriePatch>, concluir: string | null): void {
  if (typeof localStorage === "undefined") return;
  const obj: FilaPersistida = { criar, series: Object.fromEntries(series), concluir };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(obj));
  } catch {
    /* quota/privado: ignora */
  }
}
```

(e) Adicionar helpers que mexem só no `criar` sem perder o resto da fila:

```ts
export function enfileirarCriacao(id: string, input: SincronizarSessaoInput): void {
  const atual = carregar();
  salvar({ id, input }, new Map(Object.entries(atual.series)), atual.concluir);
}

export function limparCriacao(): void {
  const atual = carregar();
  salvar(null, new Map(Object.entries(atual.series)), atual.concluir);
}
```

- [ ] **Step 4: Rodar até passar**

Run: `cd apps/web && npx tsx scripts/test-fila.ts`
Expected: PASS — os 4 testes antigos + o novo (`enfileirarCriacao/limparCriacao`).

> Atenção: a mudança de assinatura de `salvar(...)` quebra os call sites em `useFilaSalvamento.ts` — eles são corrigidos na Task 8. O typecheck do web só fica verde após a Task 8.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/sessao/fila-salvamento.ts apps/web/scripts/test-fila.ts
git commit -m "feat(web): pendente criarSessao na fila de salvamento (persistência)"
```

---

## Task 8: Cliente — fila processa `criar` antes de séries/concluir

**Files:**
- Modify: `apps/web/src/features/sessao/useFilaSalvamento.ts`

**Risco (spec §9):** a ordem **criar → PATCHes → concluir** é crítica — PATCHes em séries que ainda não existem no servidor falhariam.

- [ ] **Step 1: Adicionar a dep e o ref de `criar`**

Modify `apps/web/src/features/sessao/useFilaSalvamento.ts`:

(a) Ampliar imports de `fila-salvamento.ts`:

```ts
import {
  backoffMs,
  carregar,
  ehRetentavel,
  mesclar,
  patchIgual,
  salvar,
  type CriarPend,
  type SeriePatch,
} from "./fila-salvamento.ts";
```

(b) Importar o tipo e os helpers da sessão local:

```ts
import type { SessaoExecucao } from "@hercules/shared";
import { marcarSincronizada } from "./sessao-local.ts";
```

(c) Estender `Deps`:

```ts
interface Deps {
  sincronizarSessao: (id: string, input: CriarPend["input"]) => Promise<SessaoExecucao>;
  registrarSerie: (serieId: string, patch: SeriePatch) => Promise<void>;
  concluirSessao: (sessaoId: string) => Promise<ResumoTreino>;
  onConcluido: (resumo: ResumoTreino) => void;
  onErroFatal: (msg: string) => void;
}
```

(d) Adicionar o ref junto aos outros (`pendentes`, `concluirPend`):

```ts
  const criarPend = useRef<CriarPend | null>(null);
```

- [ ] **Step 2: Persistir e contar o `criar` no status**

(a) Atualizar `persistir`:

```ts
  const persistir = useCallback(() => salvar(criarPend.current, pendentes.current, concluirPend.current), []);
```

(b) Atualizar `recomputarStatus` pra considerar o `criar`:

```ts
  const recomputarStatus = useCallback(() => {
    if (enviando.current) return setStatus("salvando");
    const temPendencia = criarPend.current !== null || pendentes.current.size > 0 || concluirPend.current !== null;
    setStatus(temPendencia ? "pendente" : "ok");
  }, []);
```

- [ ] **Step 3: Processar `criar` no início do `flush`**

Dentro de `flush`, logo após `const { registrarSerie, concluirSessao, onConcluido, onErroFatal } = depsRef.current;` (e antes do `try` que processa as séries), adicionar a desestruturação de `sincronizarSessao` e o bloco de criação. Substituir a linha de desestruturação por:

```ts
    const { sincronizarSessao, registrarSerie, concluirSessao, onConcluido, onErroFatal } = depsRef.current;

    // (0) Criação da sessão offline tem que confirmar ANTES de qualquer PATCH de série.
    if (criarPend.current) {
      try {
        await sincronizarSessao(criarPend.current.id, criarPend.current.input);
        marcarSincronizada();
        criarPend.current = null;
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) {
          enviando.current = false;
          recomputarStatus();
          agendarRetry();
          return;
        }
        criarPend.current = null;
        persistir();
        onErroFatal(`Não foi possível criar a sessão (erro ${err instanceof ApiError ? err.status : "de rede"})`);
      }
    }
```

> O `try { ... }` existente (séries → concluir) permanece logo depois. Como o `criar` só sai da fila quando confirma, e os PATCHes só rodam depois deste bloco, a ordem fica garantida.

- [ ] **Step 4: Atualizar o carregamento inicial (useEffect)**

No `useEffect` que faz `const p = carregar(); pendentes.current = ...; concluirPend.current = ...;`, adicionar:

```ts
    criarPend.current = p.criar;
```

(logo após `concluirPend.current = p.concluir;`)

- [ ] **Step 5: Typecheck do web (agora fecha)**

Run: `cd apps/web && npm run typecheck`
Expected: sem erros (a assinatura nova de `salvar` casa com os call sites; `SessaoPage` ainda não passa `sincronizarSessao` — será erro de tipo aqui se `Deps` exigir; por isso a Task 9 conclui a integração). 

> Se o typecheck acusar `SessaoPage` faltando `sincronizarSessao`, isso é esperado e some ao concluir a Task 9. Pode rodar o typecheck final só ao fim da Task 9.

- [ ] **Step 6: Rodar o teste de fila (regressão)**

Run: `cd apps/web && npx tsx scripts/test-fila.ts`
Expected: PASS (as funções puras não mudaram de comportamento).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/sessao/useFilaSalvamento.ts
git commit -m "feat(web): fila sincroniza criação da sessão antes dos PATCHes/concluir"
```

---

## Task 9: Cliente — fallback local em buscar/descartar + ligar a dep na SessaoPage

**Files:**
- Modify: `apps/web/src/features/sessao/sessao.api.ts`
- Modify: `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Fallback local em `buscarSessao`/`buscarSessaoAtiva`/`descartarSessao`**

Modify `apps/web/src/features/sessao/sessao.api.ts` — importar os helpers locais:

```ts
import { carregarLocal, limparLocal } from "./sessao-local.ts";
import { limparCriacao } from "./fila-salvamento.ts";
```

Substituir `buscarSessao`, `buscarSessaoAtiva` e `descartarSessao` por:

```ts
export const buscarSessao = async (id: string): Promise<SessaoExecucao> => {
  const local = carregarLocal();
  if (local && local.sessao.id === id && !local.sincronizada) return local.sessao;
  return apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`);
};

export const buscarSessaoAtiva = async (): Promise<SessaoExecucao | null> => {
  const local = carregarLocal();
  if (local && !local.sincronizada) return local.sessao;
  try {
    const r = await apiFetch<SessaoExecucao | undefined>("/api/v1/sessao-ativa");
    return r ?? null;
  } catch {
    return null; // offline e sem sessão local
  }
};

export const descartarSessao = async (id: string): Promise<void> => {
  const local = carregarLocal();
  if (local && local.sessao.id === id && !local.sincronizada) {
    limparLocal();
    limparCriacao();
    return; // sessão só existe localmente; nada a apagar no servidor
  }
  return apiFetch(`/api/v1/sessoes/${encodeURIComponent(id)}`, { method: "DELETE" });
};
```

> Após o sync, `marcarSincronizada()` deixa `sincronizada=true`, então os `buscar*` voltam a ler do servidor (fonte da verdade) — atende a spec §4.

- [ ] **Step 2: Passar `sincronizarSessao` à fila na SessaoPage**

Modify `apps/web/src/routes/SessaoPage.tsx`:

(a) Incluir `sincronizarSessao` no import existente da API de sessão:

```ts
import { buscarSessao, registrarSerie, concluirSessao, descartarSessao, sincronizarSessao } from "../features/sessao/sessao.api.ts";
```

(b) Adicionar a dep no `useFilaSalvamento({...})`:

```ts
  const fila = useFilaSalvamento({
    sincronizarSessao,
    registrarSerie,
    concluirSessao,
    onConcluido: (r) => setResumo(r),
    onErroFatal: (m) => setErro(m),
  });
```

- [ ] **Step 3: Typecheck do web**

Run: `cd apps/web && npm run typecheck`
Expected: sem erros.

- [ ] **Step 4: Regressões de teste puro**

Run: `cd apps/web && npx tsx scripts/test-fila.ts && npx tsx scripts/test-sessao-local.ts`
Expected: ambos verdes.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/sessao/sessao.api.ts apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(web): fallback de sessão local em buscar/descartar e ligação da fila à sincronização"
```

---

## Task 10: Cliente — "Iniciar treino" com caminho duplo (online/offline)

**Files:**
- Modify: `apps/web/src/routes/RotinaEditorPage.tsx`

- [ ] **Step 1: Imports e query de cargas**

Modify `apps/web/src/routes/RotinaEditorPage.tsx`:

(a) Garantir os imports:

```ts
import { iniciarSessao, buscarCargasRecentes } from "../features/sessao/sessao.api.ts";
import { iniciarSessaoOffline } from "../features/sessao/sessao-local.ts";
```

(b) Adicionar a query de cargas (perto da `useQuery` da rotina). `staleTime` curto, mas o SW garante o offline:

```ts
  const { data: cargas } = useQuery({
    queryKey: ["cargas-recentes"],
    queryFn: buscarCargasRecentes,
    staleTime: 5 * 60 * 1000,
  });
```

- [ ] **Step 2: Estado de erro pro aviso offline**

Adicionar um estado de erro perto dos outros `useState` do componente:

```ts
  const [erroInicio, setErroInicio] = useState<string | null>(null);
```

- [ ] **Step 3: Reescrever a mutation `iniciar` com caminho duplo**

Substituir a `const iniciar = useMutation({ ... })` atual por:

```ts
  const iniciar = useMutation({
    mutationFn: async (): Promise<{ id: string }> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (!rotina) throw new Error("Abra esta ficha online ao menos uma vez para treinar sem internet.");
        return iniciarSessaoOffline(rotina, cargas ?? {});
      }
      return iniciarSessao(novoId(), id);
    },
    onSuccess: (s) => nav(`/sessao/${s.id}`),
    onError: (e) => setErroInicio((e as Error).message),
  });
```

- [ ] **Step 4: Exibir o aviso de erro (quando offline sem cache)**

Logo abaixo do botão "Iniciar treino" (dentro do mesmo bloco do header de Exercícios), adicionar:

```tsx
        {erroInicio && (
          <p className="px-5 pt-2 text-sm text-amber-400">{erroInicio}</p>
        )}
```

> Se a ficha nunca foi aberta online, a própria `useQuery` da rotina falha (sem cache do SW) e o botão (condicionado a `rotina.exercicios.length > 0`) não aparece; nesse caso o usuário vê a tela de carregando/erro padrão da página. O aviso acima cobre o caso de a ficha estar em cache mas o início offline ainda assim falhar.

- [ ] **Step 5: Typecheck + build de produção do web**

Run: `cd apps/web && npm run typecheck && npm run build`
Expected: typecheck limpo e bundle de produção gerado sem erro.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/routes/RotinaEditorPage.tsx
git commit -m "feat(web): iniciar treino offline quando sem rede (caminho duplo)"
```

---

## Task 11: Verificação final (build, smokes, testes, manual)

**Files:** nenhum (só execução)

- [ ] **Step 1: Typecheck e build de todo o monorepo**

Run: `cd C:/Cerberus/repos/hercules && pnpm typecheck && pnpm build`
Expected: todas as workspaces (shared/api/web) verdes; bundle da API (tsup, com `noExternal` do shared) e do web gerados.

- [ ] **Step 2: Todos os testes puros**

Run:
```bash
cd C:/Cerberus/repos/hercules/packages/shared && npx tsx src/sessao-montagem.test.ts
cd C:/Cerberus/repos/hercules/apps/web && npm run test:fila && npm run test:sessao-local && npm run test:proxima && npm run test:timer && npm run test:auth-offline
```
Expected: todos verdes (incluindo os pré-existentes — sem regressão).

- [ ] **Step 3: Todos os smokes de API que tocam sessão**

Run: `cd C:/Cerberus/repos/hercules/apps/api && npm run smoke:offline && npm run smoke:sessao && npm run smoke:rotinas && npm run smoke:isolamento`
Expected: `TODOS OS CHECKS PASSARAM` em cada um. (`smoke:isolamento` garante que `cargas-recentes`/`PUT` respeitam o dono.)

- [ ] **Step 4: Teste manual em modo avião (a real do recurso)**

Roteiro (PWA instalado ou navegador; fechar todas as instâncias antes pra o SW novo assumir — gotcha iOS):
1. **Online:** abrir uma ficha (`/rotina/:id`) ao menos uma vez (cacheia ficha + cargas-recentes).
2. Ativar **modo avião**.
3. Na ficha, tocar **Iniciar treino** → deve navegar pra `/sessao/:id` com séries pré-preenchidas (carga = última vez).
4. Registrar reps/peso em algumas séries, marcar feitas, usar o descanso, **Concluir treino** → tela de parabéns aparece (status fica "Sem conexão — salva sozinho quando voltar").
5. Reabrir o app ainda offline → a sessão local persiste (sessão ativa local).
6. **Desativar modo avião** → a fila envia **criar → PATCHes → concluir**; ao terminar, conferir no **Histórico** (e no servidor) que a sessão e os registros apareceram, com os mesmos dados.
7. Repetir uma vez forçando reconexão no meio (matar/abrir o app) pra validar a **idempotência** (não duplica a sessão).

Expected: sessão criada offline aparece íntegra no servidor após reconectar; sem duplicatas.

- [ ] **Step 5: Commit final (se houver ajuste do manual) e atualizar o HANDOFF**

```bash
git add -A
git commit -m "test(offline-etapa2): verificação final (smokes + manual modo avião)"
```

Depois, atualizar `HANDOFF.md` do vault (frente Hércules) marcando a Etapa 2 entregue e o que falta (ex.: Fatia 6).

---

## Notas de risco recapituladas (da spec §9)

- **Refactor da montagem (online):** coberto por `smoke:sessao` — rodar após a Task 2 e na verificação final.
- **Ordem na fila (criar → PATCHes → concluir):** garantida no `flush` (Task 8); o `criar` só sai da fila quando confirma.
- **Fonte da verdade local vs servidor:** flag `sincronizada`; após sync, `buscar*` voltam ao servidor.
- **Conflito de sessão em andamento:** `PUT`/`iniciarOuRetomar` descartam a anterior (single-device).
- **Atualização do SW/app:** fechar todas as instâncias antes de testar (gotcha iOS).
- **Ficha/cargas nunca cacheadas offline:** o app avisa ("abra a ficha online ao menos uma vez").
