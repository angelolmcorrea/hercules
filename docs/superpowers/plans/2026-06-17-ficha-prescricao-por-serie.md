# Ficha — prescrição por série + atalho de evolução — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ficha passa a guardar reps+carga por série (prescrição por série) editáveis num layout estilo execução, e cada exercício ganha um atalho "Ver evolução".

**Architecture:** Tabela nova `rotina_exercicio_series` (1 linha/série) + migração que preserva as fichas atuais. Backend lê/grava séries (PATCH = full replace em transação). Lógica pura de montagem da sessão (`packages/shared`) passa a iterar as séries. Front reescreve a configuração do exercício no editor de ficha.

**Tech Stack:** Postgres 18 (node-pg-migrate, SQL), Fastify + `pg`, TypeScript, React + React Query + React Router.

Spec: `docs/superpowers/specs/2026-06-17-ficha-prescricao-por-serie-design.md`

**Ambiente:** `pnpm` não está no PATH — use `corepack pnpm ...` ou `npx`. Testes do shared: `cd packages/shared && npx tsx --test src/<arquivo>.test.ts`. Typecheck: `npx tsc --noEmit` por pacote. Smokes: `cd apps/api && npx tsx scripts/smoke-<nome>.ts`. Migration: `corepack pnpm --filter @hercules/api migrate:up`. Banco `hercules_dev` de pé, usuário `angelo`/`142536`. Trabalhar na `master` (consentido).

---

## Task 1: Migration — tabela `rotina_exercicio_series` + popular

**Files:**
- Create: `apps/api/migrations/1781700000000_rotina-exercicio-series.sql`

- [ ] **Step 1: Criar o arquivo de migration**

Create `apps/api/migrations/1781700000000_rotina-exercicio-series.sql`:

```sql
-- Up Migration

-- Prescrição por série da ficha (substitui reps/peso únicos por linha por série).
-- 1 linha por série planejada de um rotina_exercicio. num_serie é 1..N contíguo.
CREATE TABLE rotina_exercicio_series (
  id                  TEXT PRIMARY KEY,
  rotina_exercicio_id TEXT NOT NULL REFERENCES rotina_exercicios(id) ON DELETE CASCADE,
  num_serie           SMALLINT NOT NULL,
  reps_alvo           TEXT,
  peso_alvo           NUMERIC(6,2),
  UNIQUE (rotina_exercicio_id, num_serie)
);

CREATE INDEX ix_res_re ON rotina_exercicio_series (rotina_exercicio_id);

-- Popula a partir dos dados atuais (valores únicos -> N séries iguais),
-- preservando todas as fichas existentes. series_alvo null/<=0 vira 3.
INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
SELECT gen_random_uuid()::text, re.id, gs.n, re.reps_alvo, re.peso_alvo
  FROM rotina_exercicios re
  CROSS JOIN LATERAL generate_series(1, GREATEST(COALESCE(re.series_alvo, 3), 1)) AS gs(n);

-- Down Migration

DROP TABLE rotina_exercicio_series;
```

- [ ] **Step 2: Aplicar a migration**

Run: `corepack pnpm --filter @hercules/api migrate:up`
Expected: cria a migration `1781700000000_rotina-exercicio-series` e popula sem erro.

- [ ] **Step 3: Conferir a população**

Run (psql via .env — ou um one-off tsx). Comando rápido com tsx:
```bash
cd apps/api && npx tsx -e "import {pool} from './src/db/pool.js'; const r = await pool.query('SELECT (SELECT count(*) FROM rotina_exercicios) AS vinculos, (SELECT count(*) FROM rotina_exercicio_series) AS series'); console.log(r.rows[0]); await pool.end();"
```
Expected: `series >= vinculos` (cada vínculo gerou ≥1 série).

- [ ] **Step 4: Commit**

```bash
git add apps/api/migrations/1781700000000_rotina-exercicio-series.sql
git commit -m "feat(db): tabela rotina_exercicio_series + migração preservando fichas"
```

---

## Task 2: Contrato compartilhado (`@hercules/shared`)

**Files:**
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Adicionar `SerieAlvo` e os campos `series`**

Modify `packages/shared/src/index.ts`:

Logo após a interface `RotinaExercicio` (antes de `RotinaDetalhe`), adicionar:

```ts
// Prescrição de uma série da ficha (reps/carga por série).
export interface SerieAlvo {
  numSerie: number;        // 1..N contíguo
  repsAlvo: string | null; // número único (normalizado)
  pesoAlvo: number | null; // kg
}
```

No corpo de `RotinaExercicio`, adicionar o campo `series`:

```ts
  series: SerieAlvo[]; // prescrição por série (ordenada por numSerie)
```

Em `RotinaExercicioInput`, adicionar (opcional — POST sem séries cai no default do backend):

```ts
  series?: { repsAlvo: string | null; pesoAlvo: number | null }[]; // ordem = num_serie
```

- [ ] **Step 2: Typecheck do shared**

Run: `cd packages/shared && npx tsc --noEmit`
Expected: erros esperados em `sessao-montagem.ts` (ainda usa os campos antigos) — serão resolvidos na Task 3. Se quiser isolar, pode seguir; o typecheck final do shared é o gate da Task 3.

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/index.ts
git commit -m "feat(shared): tipo SerieAlvo + series em RotinaExercicio/Input"
```

---

## Task 3: Montagem da sessão por série (`sessao-montagem.ts`) — TDD

**Files:**
- Modify: `packages/shared/src/sessao-montagem.ts`
- Modify: `packages/shared/src/sessao-montagem.test.ts`

- [ ] **Step 1: Reescrever o teste pra `series`**

Replace `packages/shared/src/sessao-montagem.test.ts` inteiro por:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarSeriesDaFicha, type MontarExercicio } from "./sessao-montagem.js";

const exs: MontarExercicio[] = [
  {
    id: "re1", exercicioId: "ex1", exercicio: { nome: "Supino" }, posicao: 0,
    series: [
      { numSerie: 1, repsAlvo: "10", pesoAlvo: 40 },
      { numSerie: 2, repsAlvo: "8", pesoAlvo: 42 },
    ],
  },
  {
    id: "re2", exercicioId: "ex2", exercicio: { nome: "Agacho" }, posicao: 1,
    series: [
      { numSerie: 1, repsAlvo: null, pesoAlvo: null },
      { numSerie: 2, repsAlvo: null, pesoAlvo: null },
      { numSerie: 3, repsAlvo: null, pesoAlvo: null },
    ],
  },
];

function idSeq(): () => string {
  let n = 0;
  return () => `id${++n}`;
}

test("nº de séries = series.length por exercício", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re1").length, 2);
  assert.equal(s.filter((x) => x.rotinaExercicioId === "re2").length, 3);
});

test("numSerie vem da série; sequencial a partir de 1", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re1").map((x) => x.numSerie), [1, 2]);
  assert.deepEqual(s.filter((x) => x.rotinaExercicioId === "re2").map((x) => x.numSerie), [1, 2, 3]);
});

test("peso: cargas[i] (última vez) tem prioridade; senão pesoAlvo da série; senão null", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [50, 52] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [50, 52]);
  const re2 = s.filter((x) => x.rotinaExercicioId === "re2");
  assert.deepEqual(re2.map((x) => x.peso), [null, null, null]);
});

test("peso: falta carga numa série cai no pesoAlvo da série", () => {
  const s = montarSeriesDaFicha(exs, { ex1: [50] }, idSeq());
  const re1 = s.filter((x) => x.rotinaExercicioId === "re1");
  assert.deepEqual(re1.map((x) => x.peso), [50, 42]); // série 2 sem carga -> pesoAlvo 42
});

test("ids do novoId; repsAlvo/exercicioNome/posicaoEx preenchidos", () => {
  const s = montarSeriesDaFicha(exs, {}, idSeq());
  assert.deepEqual(s.map((x) => x.id), ["id1", "id2", "id3", "id4", "id5"]);
  assert.equal(s[0]!.repsAlvo, "10");
  assert.equal(s[2]!.repsAlvo, ""); // null -> ""
  assert.equal(s[0]!.exercicioNome, "Supino");
  assert.equal(s[2]!.posicaoEx, 1);
});

console.log("sessao-montagem: testes definidos");
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `cd packages/shared && npx tsx --test src/sessao-montagem.test.ts`
Expected: FAIL (tipo `MontarExercicio` ainda tem `seriesAlvo/repsAlvo/pesoAlvo`, não `series`).

- [ ] **Step 3: Refatorar `sessao-montagem.ts`**

Modify `packages/shared/src/sessao-montagem.ts` — trocar a interface `MontarExercicio` e o corpo de `montarSeriesDaFicha`:

```ts
import type { SerieAlvo } from "./index.js";

export interface MontarExercicio {
  id: string; // rotina_exercicio_id
  exercicioId: string;
  exercicio: { nome: string };
  posicao: number;
  series: SerieAlvo[];
}
```

```ts
export function montarSeriesDaFicha(
  exercicios: MontarExercicio[],
  cargas: Record<string, number[]>,
  novoId: () => string,
): SerieMontada[] {
  const series: SerieMontada[] = [];
  for (const re of exercicios) {
    const pesos = cargas[re.exercicioId] ?? [];
    re.series.forEach((s, i) => {
      series.push({
        id: novoId(),
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        exercicioNome: re.exercicio.nome,
        posicaoEx: re.posicao,
        numSerie: s.numSerie,
        repsAlvo: s.repsAlvo ?? "",
        peso: pesos[i] ?? s.pesoAlvo ?? null, // última vez > prescrição
      });
    });
  }
  return series;
}
```

(`SerieMontada`, `SincronizarSessaoInput`, `NovaSerieInput` ficam como estão.)

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `cd packages/shared && npx tsx --test src/sessao-montagem.test.ts`
Expected: PASS (todos os testes).

- [ ] **Step 5: Typecheck do shared**

Run: `cd packages/shared && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/sessao-montagem.ts packages/shared/src/sessao-montagem.test.ts
git commit -m "feat(shared): montarSeriesDaFicha itera prescrição por série"
```

---

## Task 4: Backend — leitura/escrita das séries (`db/rotinas.ts`)

**Files:**
- Modify: `apps/api/src/db/rotinas.ts`

- [ ] **Step 1: Importar `randomUUID`**

Modify `apps/api/src/db/rotinas.ts` — no topo:

```ts
import { randomUUID } from "node:crypto";
```

E no import de tipos do `@hercules/shared`, acrescentar `SerieAlvo`:

```ts
import type { Rotina, RotinaDetalhe, RotinaExercicio, RotinaExercicioInput, RotinaInput, SerieAlvo } from "@hercules/shared";
```

- [ ] **Step 2: Ler as séries em `listarExercicios`**

Modify `listarExercicios` — após montar `out` (mas antes do `return out`), buscar as séries de todos os vínculos numa query e anexá-las. Substituir o corpo da função por:

```ts
export async function listarExercicios(usuarioId: string, rotinaId: string): Promise<RotinaExercicio[]> {
  const { rows } = await db().query<RotinaExercicioRow>(
    `SELECT id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo
       FROM rotina_exercicios WHERE rotina_id = $1 ORDER BY posicao, criado_em`,
    [rotinaId],
  );
  const ids = rows.map((r) => r.id);
  const seriesPorVinculo = await listarSeries(ids);
  const out: RotinaExercicio[] = [];
  for (const r of rows) {
    const ex = await buscarExercicio(usuarioId, r.exercicio_id);
    if (!ex) continue;
    out.push({
      id: r.id,
      rotinaId: r.rotina_id,
      exercicioId: r.exercicio_id,
      posicao: r.posicao,
      seriesAlvo: r.series_alvo,
      repsAlvo: r.reps_alvo,
      descansoSeg: r.descanso_seg,
      pesoAlvo: r.peso_alvo === null ? null : Number(r.peso_alvo),
      series: seriesPorVinculo.get(r.id) ?? [],
      exercicio: ex,
    });
  }
  return out;
}

interface SerieRow { rotina_exercicio_id: string; num_serie: number; reps_alvo: string | null; peso_alvo: string | null }

async function listarSeries(vinculoIds: string[]): Promise<Map<string, SerieAlvo[]>> {
  const mapa = new Map<string, SerieAlvo[]>();
  if (vinculoIds.length === 0) return mapa;
  const { rows } = await db().query<SerieRow>(
    `SELECT rotina_exercicio_id, num_serie, reps_alvo, peso_alvo
       FROM rotina_exercicio_series
      WHERE rotina_exercicio_id = ANY($1::text[])
      ORDER BY rotina_exercicio_id, num_serie`,
    [vinculoIds],
  );
  for (const r of rows) {
    const lista = mapa.get(r.rotina_exercicio_id) ?? [];
    lista.push({ numSerie: r.num_serie, repsAlvo: r.reps_alvo, pesoAlvo: r.peso_alvo === null ? null : Number(r.peso_alvo) });
    mapa.set(r.rotina_exercicio_id, lista);
  }
  return mapa;
}
```

- [ ] **Step 3: Helper de gravação das séries + default**

Modify `apps/api/src/db/rotinas.ts` — adicionar helpers (perto de `adicionarExercicio`):

```ts
type SerieInput = { repsAlvo: string | null; pesoAlvo: number | null };

// 1..12 séries; default 3x reps "12" peso null quando nada veio.
function seriesOuDefault(series: SerieInput[] | undefined): SerieInput[] {
  const base = series && series.length > 0 ? series : [
    { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null },
  ];
  return base.slice(0, 12);
}

// Substitui todas as séries do vínculo (delete + insert), dentro de um client em transação.
async function gravarSeries(client: import("pg").PoolClient, vinculoId: string, series: SerieInput[]): Promise<void> {
  await client.query(`DELETE FROM rotina_exercicio_series WHERE rotina_exercicio_id = $1`, [vinculoId]);
  for (let i = 0; i < series.length; i++) {
    await client.query(
      `INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), vinculoId, i + 1, normalizarReps(series[i]!.repsAlvo), series[i]!.pesoAlvo],
    );
  }
  await client.query(`UPDATE rotina_exercicios SET series_alvo = $2 WHERE id = $1`, [vinculoId, series.length]);
}
```

- [ ] **Step 4: `adicionarExercicio` em transação (vínculo + séries)**

Modify `adicionarExercicio` — substituir por:

```ts
export async function adicionarExercicio(usuarioId: string, rotinaId: string, input: RotinaExercicioInput): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8
        WHERE EXISTS (SELECT 1 FROM rotinas r WHERE r.id = $2 AND r.usuario_id = $9 AND r.deleted_at IS NULL)`,
      [input.id, rotinaId, input.exercicioId, input.posicao ?? 0, null, normalizarReps(input.repsAlvo), input.descansoSeg ?? null, input.pesoAlvo ?? null, usuarioId],
    );
    if ((rowCount ?? 0) === 0) { await client.query("ROLLBACK"); return false; }
    await gravarSeries(client, input.id, seriesOuDefault(input.series));
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
```

- [ ] **Step 5: `atualizarExercicio` grava séries quando vierem**

Modify `atualizarExercicio` — adicionar `series?` na assinatura e gravar em transação quando presente. Substituir a função por:

```ts
export async function atualizarExercicio(
  usuarioId: string,
  id: string,
  patch: { posicao?: number; seriesAlvo?: number | null; repsAlvo?: string | null; descansoSeg?: number | null; pesoAlvo?: number | null; series?: SerieInput[] },
): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    // Posse herdada da rotina pai: confere antes de tocar em qualquer coisa.
    const dono = await client.query(
      `SELECT 1 FROM rotina_exercicios re
         WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)`,
      [id, usuarioId],
    );
    if ((dono.rowCount ?? 0) === 0) { await client.query("ROLLBACK"); return false; }

    const sets: string[] = [];
    const vals: unknown[] = [];
    const add = (col: string, val: unknown): void => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    if (patch.posicao !== undefined) add("posicao", patch.posicao);
    if (patch.seriesAlvo !== undefined) add("series_alvo", patch.seriesAlvo);
    if (patch.repsAlvo !== undefined) add("reps_alvo", normalizarReps(patch.repsAlvo));
    if (patch.descansoSeg !== undefined) add("descanso_seg", patch.descansoSeg);
    if (patch.pesoAlvo !== undefined) add("peso_alvo", patch.pesoAlvo);
    if (sets.length > 0) {
      vals.push(id);
      await client.query(`UPDATE rotina_exercicios SET ${sets.join(", ")} WHERE id = $${vals.length}`, vals);
    }
    if (patch.series !== undefined) {
      await gravarSeries(client, id, seriesOuDefault(patch.series)); // sincroniza series_alvo
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
```

- [ ] **Step 6: Typecheck da API**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/db/rotinas.ts
git commit -m "feat(api): db/rotinas lê e grava séries (full replace transacional)"
```

---

## Task 5: Backend — rota aceita/valida `series`

**Files:**
- Modify: `apps/api/src/routes/rotinas.ts`

- [ ] **Step 1: Validar `series` no POST e PATCH**

Modify `apps/api/src/routes/rotinas.ts`:

No topo, adicionar helper de validação (após `diasValidos`):

```ts
// Séries da ficha: 1..12, reps numérico-ou-vazio, peso número-ou-null.
function seriesValidas(v: unknown): { repsAlvo: string | null; pesoAlvo: number | null }[] | null | undefined {
  if (v === undefined) return undefined; // não enviado
  if (!Array.isArray(v) || v.length < 1 || v.length > 12) return null;
  const out: { repsAlvo: string | null; pesoAlvo: number | null }[] = [];
  for (const s of v) {
    const o = s as { repsAlvo?: unknown; pesoAlvo?: unknown };
    const reps = o.repsAlvo == null || o.repsAlvo === "" ? null : String(o.repsAlvo);
    const peso = o.pesoAlvo == null || o.pesoAlvo === "" ? null : Number(o.pesoAlvo);
    if (peso !== null && !Number.isFinite(peso)) return null;
    out.push({ repsAlvo: reps, pesoAlvo: peso });
  }
  return out;
}
```

Na rota `POST /api/v1/rotinas/:id/exercicios`, antes do `try`, validar e repassar:

```ts
    const series = seriesValidas((body as { series?: unknown }).series);
    if (series === null) return reply.code(400).send({ error: "series inválido (1 a 12, peso numérico)" });
```

E passar `series` ao db trocando a chamada:

```ts
      const ok = await rotinasDb.adicionarExercicio(req.usuario!.id, id, { ...(body as RotinaExercicioInput), series: series ?? undefined });
```

Na rota `PATCH /api/v1/rotina-exercicios/:id`, validar e incluir no patch:

```ts
    const series = seriesValidas((body as { series?: unknown }).series);
    if (series === null) return reply.code(400).send({ error: "series inválido (1 a 12, peso numérico)" });
    const ok = await rotinasDb.atualizarExercicio(req.usuario!.id, id, { ...body, series: series ?? undefined });
```

(Remover a linha antiga `const ok = await rotinasDb.atualizarExercicio(...)` substituída acima.)

- [ ] **Step 2: Typecheck da API**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/routes/rotinas.ts
git commit -m "feat(api): rotas de ficha validam e repassam series (1..12)"
```

---

## Task 6: Smoke — séries na ficha

**Files:**
- Modify: `apps/api/scripts/smoke-rotinas.ts`

- [ ] **Step 1: Estender o smoke**

Modify `apps/api/scripts/smoke-rotinas.ts`. Primeiro, garantir o import de `randomUUID` **no topo do arquivo** (ESM não aceita `import` no meio). Se ainda não houver, adicionar como primeira linha:

```ts
import { randomUUID } from "node:crypto";
```

Depois, antes do bloco final de resumo/`process.exit`, acrescentar o cenário de séries (reusa `app`, `cookie`, `check`, `randomUUID` já no escopo do módulo):

```ts
// --- Fatia: prescrição por série ---
{
  const exId = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } }).then((r) => (r.json() as Array<{ id: string }>)[0]!.id));
  const rotId = randomUUID();
  await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rotId, nome: "Smoke Séries" } });
  const vincId = randomUUID();
  const add = await app.inject({
    method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie },
    payload: { id: vincId, exercicioId: exId, posicao: 0, series: [{ repsAlvo: "12", pesoAlvo: 20 }, { repsAlvo: "10", pesoAlvo: 25 }] },
  });
  check("add exercício com séries => 201", add.statusCode === 201, add.statusCode);

  const det1 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ series: Array<{ numSerie: number; repsAlvo: string | null; pesoAlvo: number | null }> }> };
  const s1 = det1.exercicios[0]!.series;
  check("leu 2 séries na ordem", s1.length === 2 && s1[0]!.numSerie === 1 && s1[1]!.numSerie === 2, s1);
  check("série 2: reps 10 peso 25", s1[1]!.repsAlvo === "10" && s1[1]!.pesoAlvo === 25, s1[1]);

  const patch = await app.inject({
    method: "PATCH", url: `/api/v1/rotina-exercicios/${vincId}`, headers: { cookie },
    payload: { series: [{ repsAlvo: "8", pesoAlvo: 30 }] },
  });
  check("patch full-replace => 204", patch.statusCode === 204, patch.statusCode);
  const det2 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ seriesAlvo: number | null; series: Array<{ numSerie: number; repsAlvo: string | null }> }> };
  const s2 = det2.exercicios[0]!.series;
  check("após replace: 1 série, reps 8, series_alvo=1", s2.length === 1 && s2[0]!.repsAlvo === "8" && det2.exercicios[0]!.seriesAlvo === 1, { s2, seriesAlvo: det2.exercicios[0]!.seriesAlvo });

  const sInvalid = await app.inject({ method: "PATCH", url: `/api/v1/rotina-exercicios/${vincId}`, headers: { cookie }, payload: { series: [] } });
  check("series vazio => 400", sInvalid.statusCode === 400, sInvalid.statusCode);

  await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } });
}
```

- [ ] **Step 2: Rodar o smoke**

Run: `cd apps/api && npx tsx scripts/smoke-rotinas.ts`
Expected: `TODOS OS CHECKS PASSARAM` (exit 0).

- [ ] **Step 3: Rodar o smoke de sessão (não regrediu)**

Run: `cd apps/api && npx tsx scripts/smoke-sessao.ts`
Expected: passa (a montagem online segue íntegra após o refactor).

- [ ] **Step 4: Commit**

```bash
git add apps/api/scripts/smoke-rotinas.ts
git commit -m "test(api): smoke cobre séries da ficha (add/ler/replace/validação)"
```

---

## Task 7: Front — editor com séries editáveis (`RotinaEditorPage`)

**Files:**
- Modify: `apps/web/src/features/rotinas/rotinas.api.ts`
- Modify: `apps/web/src/routes/RotinaEditorPage.tsx`

- [ ] **Step 1: API aceita `series`**

Modify `apps/web/src/features/rotinas/rotinas.api.ts` — trocar a assinatura de `atualizarVinculo` e o tipo do body de `adicionarExercicio` (que usa `RotinaExercicioInput`, já com `series` opcional após Task 2):

```ts
export const atualizarVinculo = (
  id: string,
  body: { posicao?: number; descansoSeg?: number | null; series?: { repsAlvo: string | null; pesoAlvo: number | null }[] },
): Promise<void> => apiFetch(`/api/v1/rotina-exercicios/${encodeURIComponent(id)}`, { method: "PATCH", body });
```

(`adicionarExercicio` já tipa o body como `RotinaExercicioInput`; nada a mudar lá além de passar `series` no chamador.)

- [ ] **Step 2: Reescrever `LinhaExercicio`**

Modify `apps/web/src/routes/RotinaEditorPage.tsx` — substituir a função `LinhaExercicio` (linhas 14-84) por:

```tsx
type SerieEdit = { reps: string; peso: string };

function LinhaExercicio({ ve, aoMudar }: { ve: RotinaExercicio; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [series, setSeries] = useState<SerieEdit[]>(
    ve.series.length > 0
      ? ve.series.map((s) => ({ reps: s.repsAlvo ?? "", peso: s.pesoAlvo?.toString() ?? "" }))
      : [{ reps: "12", peso: "" }],
  );
  const [descanso, setDescanso] = useState(ve.descansoSeg?.toString() ?? "");

  const salvar = useMutation({
    mutationFn: () => atualizarVinculo(ve.id, {
      posicao: ve.posicao,
      descansoSeg: descanso === "" ? null : Number(descanso),
      series: series.map((s) => ({ repsAlvo: s.reps === "" ? null : s.reps, pesoAlvo: s.peso === "" ? null : Number(s.peso) })),
    }),
    onSuccess: () => { setAberto(false); aoMudar(); },
  });
  const remover = useMutation({ mutationFn: () => removerVinculo(ve.id), onSuccess: aoMudar });

  const setSerie = (i: number, campo: keyof SerieEdit, valor: string) =>
    setSeries((arr) => arr.map((s, j) => (j === i ? { ...s, [campo]: valor } : s)));
  const addSerie = () => setSeries((arr) => (arr.length >= 12 ? arr : [...arr, { ...arr[arr.length - 1]! }]));
  const removeSerie = (i: number) => setSeries((arr) => (arr.length <= 1 ? arr : arr.filter((_, j) => j !== i)));

  const resumo = `${ve.series.length} série${ve.series.length === 1 ? "" : "s"}` +
    (ve.series.some((s) => s.repsAlvo) ? ` · ${ve.series.map((s) => s.repsAlvo ?? "–").join(",")} reps` : "");

  return (
    <li className="border-b border-neutral-800 last:border-0">
      <div className="flex items-center gap-3 py-3">
        <button type="button" onClick={() => setAberto((e) => !e)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          {ve.exercicio.thumbUrl ? <img src={ve.exercicio.thumbUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain" /> : <div className="h-14 w-14 shrink-0 rounded-xl bg-neutral-800" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{ve.exercicio.nome}</p>
            <p className="text-sm text-neutral-500">{ve.series.length ? resumo : "toque pra configurar"}</p>
          </div>
        </button>
        <Link to={`/exercicios/${ve.exercicioId}/evolucao`} aria-label="Ver evolução" title="Ver evolução"
          className="shrink-0 rounded-full p-2 text-neutral-400 hover:bg-neutral-800 hover:text-acento">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" /></svg>
        </Link>
      </div>
      {aberto && (
        <div className="pb-3">
          <table className="w-full">
            <thead>
              <tr className="text-xs text-neutral-500"><th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso (kg)</th><th /></tr>
            </thead>
            <tbody>
              {series.map((s, i) => (
                <tr key={i} className="border-t border-neutral-800">
                  <td className="py-1.5 text-center text-neutral-400">{i + 1}</td>
                  <td className="px-1 py-1.5"><input value={s.reps} onChange={(e) => setSerie(i, "reps", e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="12" className={inputMini} /></td>
                  <td className="px-1 py-1.5"><input value={s.peso} onChange={(e) => setSerie(i, "peso", e.target.value)} inputMode="decimal" className={inputMini} /></td>
                  <td className="py-1.5 text-center">{series.length > 1 && <button type="button" onClick={() => removeSerie(i)} aria-label="remover série" className="text-neutral-500 hover:text-red-400">×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={addSerie} disabled={series.length >= 12} className="text-sm font-semibold text-acento disabled:opacity-40">+ Adicionar série</button>
            <label className="ml-auto text-xs text-neutral-400">Descanso (s)<input value={descanso} onChange={(e) => setDescanso(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="90" className={`${inputMini} w-20`} /></label>
          </div>

          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => salvar.mutate()} disabled={salvar.isPending} className="rounded-full bg-acento px-4 py-1.5 text-sm font-semibold text-black hover:bg-acento-escuro disabled:opacity-50">{salvar.isPending ? "..." : "Salvar"}</button>
            <button type="button" onClick={() => remover.mutate()} className="rounded-full px-3 py-1.5 text-sm text-red-400">Remover exercício</button>
          </div>
        </div>
      )}
    </li>
  );
}
```

- [ ] **Step 3: Exercício novo entra com séries default**

Modify `RotinaEditorPage` — na mutation `adicionar` (linha ~114), passar séries default no lugar de `seriesAlvo/repsAlvo`:

```tsx
  const adicionar = useMutation({
    mutationFn: (exercicioId: string) => adicionarExercicio(id, { id: novoId(), exercicioId, posicao: rotina?.exercicios.length ?? 0, descansoSeg: null, series: [{ repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }, { repsAlvo: "12", pesoAlvo: null }] }),
    onSuccess: () => { setBuscaEx(""); invalidar(); },
  });
```

- [ ] **Step 4: Typecheck do web**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/rotinas/rotinas.api.ts apps/web/src/routes/RotinaEditorPage.tsx
git commit -m "feat(web): editor de ficha com séries editáveis + atalho Ver evolução"
```

---

## Task 8: Build de produção

**Files:** nenhum (verificação)

- [ ] **Step 1: Build do web**

Run: `cd apps/web && corepack pnpm build`
Expected: `tsc --noEmit && vite build` sem erro.

- [ ] **Step 2: Typecheck do monorepo**

Run (da raiz): `corepack pnpm -r typecheck`
Expected: `shared`, `api`, `web` todos Done.

- [ ] **Step 3: Commit (se algo mudou)** — normalmente nada; pular se working tree limpo.

---

## Verificação final (manual, navegador)

Não é passo de código — checklist após deploy:

1. Abrir uma ficha existente → exercícios aparecem com as séries (vieram da migração).
2. Editar reps/carga de uma série; adicionar e remover série; salvar; reabrir e conferir que persistiu.
3. Adicionar exercício novo → entra com 3 séries default.
4. Iniciar treino → séries/cargas batem (carga da última vez tem prioridade sobre a prescrição).
5. Clicar no ícone "Ver evolução" na linha do exercício → abre a evolução.
