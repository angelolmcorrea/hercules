# Fatia 6 — Evolução Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a tela de Evolução por exercício — PR de carga + 3 gráficos (carga máx, 1RM Epley, volume) com filtro de período — a partir do detalhe do exercício.

**Architecture:** Funções puras de cálculo em `packages/shared` (testáveis, reusáveis no futuro RN). Backend faz a query filtrada por usuário/período e devolve `{ pr, pontos }` já calculados via essas funções. Front renderiza com Recharts; Evolução é leitura de histórico (sem fila de sync).

**Tech Stack:** TypeScript, Node `node:test`, Fastify + `pg`, React + React Query + React Router v6, Recharts.

Spec: `docs/superpowers/specs/2026-06-17-fatia-6-evolucao-design.md`

---

## Task 1: Domínio puro — `evolucao.ts` (cálculos)

**Files:**
- Create: `packages/shared/src/evolucao.ts`
- Create: `packages/shared/src/evolucao.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `packages/shared/src/evolucao.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { epley, agregarPorSessao, calcularPR, type SerieEvolucao } from "./evolucao.js";

const S = (sessaoId: string, data: string, peso: number, reps: number): SerieEvolucao => ({
  sessaoId, data, peso, reps,
});

test("epley: 100kg x 10 reps => ~133.33", () => {
  assert.ok(Math.abs(epley(100, 10) - 133.3333) < 0.001, `veio ${epley(100, 10)}`);
});

test("epley: 1 rep => o próprio peso", () => {
  assert.ok(Math.abs(epley(80, 1) - 82.6667) < 0.001, `veio ${epley(80, 1)}`);
});

test("agregarPorSessao: 1 ponto por sessão, métricas corretas", () => {
  const pontos = agregarPorSessao([
    S("s1", "2026-06-01T10:00:00Z", 100, 5),
    S("s1", "2026-06-01T10:00:00Z", 80, 10),
  ]);
  assert.equal(pontos.length, 1);
  assert.equal(pontos[0]!.cargaMax, 100);
  assert.equal(pontos[0]!.volume, 100 * 5 + 80 * 10); // 1300
  assert.ok(Math.abs(pontos[0]!.um_rm - epley(100, 5)) < 0.001); // maior Epley = o de 100x5
});

test("agregarPorSessao: ordena por data ascendente", () => {
  const pontos = agregarPorSessao([
    S("s2", "2026-06-10T10:00:00Z", 90, 5),
    S("s1", "2026-06-01T10:00:00Z", 80, 5),
  ]);
  assert.deepEqual(pontos.map((p) => p.sessaoId), ["s1", "s2"]);
});

test("agregarPorSessao: lista vazia => []", () => {
  assert.deepEqual(agregarPorSessao([]), []);
});

test("calcularPR: maior carga vence", () => {
  const pr = calcularPR([S("s1", "2026-06-01T10:00:00Z", 80, 10), S("s2", "2026-06-02T10:00:00Z", 100, 3)]);
  assert.deepEqual(pr, { peso: 100, reps: 3, data: "2026-06-02T10:00:00Z" });
});

test("calcularPR: empate de carga => mais reps vence", () => {
  const pr = calcularPR([S("s1", "2026-06-01T10:00:00Z", 100, 5), S("s2", "2026-06-02T10:00:00Z", 100, 8)]);
  assert.equal(pr!.reps, 8);
});

test("calcularPR: lista vazia => null", () => {
  assert.equal(calcularPR([]), null);
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `cd packages/shared && npx tsx --test src/evolucao.test.ts`
Expected: FAIL — `Cannot find module './evolucao.js'`.

- [ ] **Step 3: Implementar `evolucao.ts`**

Create `packages/shared/src/evolucao.ts`:

```ts
// Fatia 6 — Evolução: cálculos puros de progressão de carga por exercício.
// Entrada já filtrada (séries concluídas, sem aquecimento, peso/reps > 0).
// Sem dependência de React nem de "agora" (o período é filtrado no SQL).

export interface SerieEvolucao {
  sessaoId: string;
  data: string; // ISO (concluida_em da sessão)
  peso: number; // kg, > 0
  reps: number; // > 0
}

export interface PontoEvolucao {
  sessaoId: string;
  data: string; // ISO
  cargaMax: number; // maior peso da sessão
  um_rm: number; // maior Epley da sessão (1RM estimado, cru — front arredonda)
  volume: number; // Σ peso*reps da sessão
}

export interface PR {
  peso: number;
  reps: number;
  data: string; // ISO da sessão do recorde
}

// 1RM estimado de Epley.
export function epley(peso: number, reps: number): number {
  return peso * (1 + reps / 30);
}

// Um ponto por sessão, ordenado por data ascendente.
export function agregarPorSessao(series: SerieEvolucao[]): PontoEvolucao[] {
  const porSessao = new Map<string, SerieEvolucao[]>();
  for (const s of series) {
    const lista = porSessao.get(s.sessaoId) ?? [];
    lista.push(s);
    porSessao.set(s.sessaoId, lista);
  }
  const pontos: PontoEvolucao[] = [];
  for (const [sessaoId, lista] of porSessao) {
    pontos.push({
      sessaoId,
      data: lista[0]!.data,
      cargaMax: Math.max(...lista.map((s) => s.peso)),
      um_rm: Math.max(...lista.map((s) => epley(s.peso, s.reps))),
      volume: lista.reduce((acc, s) => acc + s.peso * s.reps, 0),
    });
  }
  pontos.sort((a, b) => a.data.localeCompare(b.data));
  return pontos;
}

// Recorde de carga: maior peso; em empate, mais reps; depois a primeira.
export function calcularPR(series: SerieEvolucao[]): PR | null {
  let melhor: SerieEvolucao | null = null;
  for (const s of series) {
    if (
      melhor === null ||
      s.peso > melhor.peso ||
      (s.peso === melhor.peso && s.reps > melhor.reps)
    ) {
      melhor = s;
    }
  }
  return melhor ? { peso: melhor.peso, reps: melhor.reps, data: melhor.data } : null;
}

// Contrato da rota GET /exercicios/:id/evolucao.
export type PeriodoEvolucao = "1m" | "3m" | "tudo";
export interface EvolucaoResponse {
  pr: PR | null;
  pontos: PontoEvolucao[];
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `cd packages/shared && npx tsx --test src/evolucao.test.ts`
Expected: PASS — `pass 8`, `fail 0`.

- [ ] **Step 5: Exportar do índice do pacote**

Modify `packages/shared/src/index.ts` — adicionar após a linha do `sessao-montagem` (linha ~8):

```ts
// Evolução (fatia 6): cálculos puros de progressão de carga + contrato da rota.
export * from "./evolucao.js";
```

- [ ] **Step 6: Typecheck do pacote**

Run: `cd packages/shared && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/evolucao.ts packages/shared/src/evolucao.test.ts packages/shared/src/index.ts
git commit -m "feat(shared): evolucao.ts — epley/agregarPorSessao/calcularPR (fatia 6)"
```

---

## Task 2: Backend — query `db/evolucao.ts`

**Files:**
- Create: `apps/api/src/db/evolucao.ts`

- [ ] **Step 1: Implementar a query**

Create `apps/api/src/db/evolucao.ts`:

```ts
import type { PeriodoEvolucao, SerieEvolucao } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("pool não inicializado");
  return pool;
}

const INTERVALO: Record<Exclude<PeriodoEvolucao, "tudo">, string> = {
  "1m": "1 month",
  "3m": "3 months",
};

interface Row {
  sessao_id: string;
  data: Date;
  peso: string; // NUMERIC vem como string no pg
  reps: number;
}

// Séries de trabalho concluídas do exercício (do próprio usuário), do mais
// antigo ao mais novo, opcionalmente recortadas por período.
export async function buscarEvolucao(
  usuarioId: string,
  exercicioId: string,
  periodo: PeriodoEvolucao,
): Promise<SerieEvolucao[]> {
  const filtroPeriodo =
    periodo === "tudo" ? "" : "AND s.concluida_em >= now() - $3::interval";
  const params: unknown[] = [usuarioId, exercicioId];
  if (periodo !== "tudo") params.push(INTERVALO[periodo]);

  const { rows } = await db().query<Row>(
    `SELECT sr.sessao_id, s.concluida_em AS data, sr.peso, sr.reps
       FROM series_registradas sr
       JOIN sessoes s ON s.id = sr.sessao_id
      WHERE s.usuario_id = $1
        AND sr.exercicio_id = $2
        AND s.status = 'concluida'
        AND sr.aquecimento = false
        AND sr.concluida = true
        AND sr.peso IS NOT NULL AND sr.peso > 0
        AND sr.reps IS NOT NULL AND sr.reps > 0
        ${filtroPeriodo}
      ORDER BY s.concluida_em ASC`,
    params,
  );

  return rows.map((r) => ({
    sessaoId: r.sessao_id,
    data: r.data.toISOString(),
    peso: Number(r.peso),
    reps: r.reps,
  }));
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/db/evolucao.ts
git commit -m "feat(api): db/evolucao — buscarEvolucao por usuário/exercício/período"
```

---

## Task 3: Backend — rota `GET /exercicios/:id/evolucao`

**Files:**
- Modify: `apps/api/src/routes/exercicios.ts`

- [ ] **Step 1: Adicionar a rota**

Modify `apps/api/src/routes/exercicios.ts`:

No topo, adicionar imports:

```ts
import * as evolucaoDb from "../db/evolucao.js";
import { agregarPorSessao, calcularPR, type EvolucaoResponse, type PeriodoEvolucao } from "@hercules/shared";
```

Antes do fechamento da função `exerciciosRoutes` (depois da rota `POST /api/v1/exercicios`, antes do `}` final):

```ts
  app.get("/api/v1/exercicios/:id/evolucao", async (req): Promise<EvolucaoResponse> => {
    const { id } = req.params as { id: string };
    const raw = (req.query as { periodo?: string }).periodo;
    const periodo: PeriodoEvolucao = raw === "1m" || raw === "tudo" ? raw : "3m";
    const series = await evolucaoDb.buscarEvolucao(req.usuario!.id, id, periodo);
    return { pr: calcularPR(series), pontos: agregarPorSessao(series) };
  });
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/routes/exercicios.ts
git commit -m "feat(api): GET /exercicios/:id/evolucao — pr + pontos por período"
```

---

## Task 4: Backend — smoke `smoke-evolucao.ts`

**Files:**
- Create: `apps/api/scripts/smoke-evolucao.ts`
- Modify: `apps/api/package.json`

- [ ] **Step 1: Escrever o smoke**

Create `apps/api/scripts/smoke-evolucao.ts`:

```ts
// Smoke da Evolução (fatia 6). Insere uma sessão concluída + séries via pool,
// chama GET /exercicios/:id/evolucao e valida pr/pontos. Limpa no fim.
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

const app = buildApp();
await app.ready();

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

async function login(): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
  return String(r.headers["set-cookie"]).split(";")[0]!;
}

const cookie = await login();
const pg = pool!;

// usuario_id do angelo + um exercicio_id válido do catálogo
const { rows: urows } = await pg.query<{ id: string }>("SELECT id FROM usuarios WHERE usuario = 'angelo'");
const usuarioId = urows[0]!.id;
const { rows: exrows } = await pg.query<{ id: string }>("SELECT id FROM exercicios LIMIT 1");
const exId = exrows[0]!.id;

const SESSAO = "smoke-evol-sessao";
async function limpar(): Promise<void> {
  await pg.query("DELETE FROM sessoes WHERE id = $1", [SESSAO]); // cascata apaga as séries
}

await limpar();
await pg.query(
  `INSERT INTO sessoes (id, usuario_id, rotina_nome, status, iniciada_em, concluida_em)
   VALUES ($1, $2, 'Smoke Evolução', 'concluida', now(), now())`,
  [SESSAO, usuarioId],
);
// 2 séries de trabalho (100x5 e 80x10) + 1 aquecimento de carga maior (200x3, deve ser ignorado)
await pg.query(
  `INSERT INTO series_registradas (id, sessao_id, exercicio_id, exercicio_nome, num_serie, reps, peso, aquecimento, concluida)
   VALUES
     ('smoke-evol-1', $1, $2, 'X', 1, 5, 100, false, true),
     ('smoke-evol-2', $1, $2, 'X', 2, 10, 80, false, true),
     ('smoke-evol-3', $1, $2, 'X', 3, 3, 200, true, true)`,
  [SESSAO, exId],
);

const r = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao?periodo=tudo`, headers: { cookie } });
check("evolucao => 200", r.statusCode === 200, r.statusCode);
const body = r.json() as { pr: { peso: number; reps: number } | null; pontos: Array<{ cargaMax: number; volume: number; um_rm: number }> };

const ponto = body.pontos.find((p) => p.cargaMax === 100 && p.volume === 1300);
check("1 ponto com cargaMax=100 e volume=1300 (aquecimento ignorado)", !!ponto, body.pontos);
check("um_rm ~= 116.67 (maior Epley = 100x5)", !!ponto && Math.abs(ponto.um_rm - 100 * (1 + 5 / 30)) < 0.01, ponto?.um_rm);
check("PR carga=100 reps=5 (ignora aquecimento 200)", body.pr?.peso === 100 && body.pr?.reps === 5, body.pr);

const r1m = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao?periodo=1m`, headers: { cookie } });
const body1m = r1m.json() as { pontos: unknown[] };
check("periodo=1m inclui a sessão recente", Array.isArray(body1m.pontos) && body1m.pontos.length >= 1, body1m.pontos.length);

const semAuth = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao` });
check("sem auth => 401", semAuth.statusCode === 401, semAuth.statusCode);

await limpar();
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pg.end();
process.exit(falhas === 0 ? 0 : 1);
```

- [ ] **Step 2: Registrar o script**

Modify `apps/api/package.json` — adicionar na seção `scripts`, junto dos outros `smoke:*`:

```json
    "smoke:evolucao": "tsx scripts/smoke-evolucao.ts",
```

- [ ] **Step 3: Rodar o smoke**

Run: `cd apps/api && pnpm smoke:evolucao`
Expected: `TODOS OS CHECKS PASSARAM` (exit 0). Requer o `hercules_dev` migrado + seed de exercícios + usuário `angelo` (mesmo pré-requisito dos outros smokes).

- [ ] **Step 4: Commit**

```bash
git add apps/api/scripts/smoke-evolucao.ts apps/api/package.json
git commit -m "test(api): smoke-evolucao — pr/pontos, exclui aquecimento, 401 sem auth"
```

---

## Task 5: Front — instalar Recharts + camada de API

**Files:**
- Modify: `apps/web/package.json` (via `pnpm add`)
- Create: `apps/web/src/features/evolucao/evolucao.api.ts`

- [ ] **Step 1: Instalar Recharts**

Run: `pnpm --filter @hercules/web add recharts`
Expected: `recharts` aparece em `apps/web/package.json` → `dependencies`.

- [ ] **Step 2: Criar a camada de API**

Create `apps/web/src/features/evolucao/evolucao.api.ts`:

```ts
import type { EvolucaoResponse, PeriodoEvolucao } from "@hercules/shared";
import { apiFetch } from "../../services/api.ts";

export function buscarEvolucao(exercicioId: string, periodo: PeriodoEvolucao): Promise<EvolucaoResponse> {
  return apiFetch<EvolucaoResponse>(
    `/api/v1/exercicios/${encodeURIComponent(exercicioId)}/evolucao?periodo=${periodo}`,
  );
}
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/features/evolucao/evolucao.api.ts pnpm-lock.yaml
git commit -m "feat(web): recharts + evolucao.api (fatia 6)"
```

---

## Task 6: Front — componente `GraficoEvolucao`

**Files:**
- Create: `apps/web/src/features/evolucao/GraficoEvolucao.tsx`

- [ ] **Step 1: Implementar o componente**

Create `apps/web/src/features/evolucao/GraficoEvolucao.tsx`:

```tsx
import type { PontoEvolucao } from "@hercules/shared";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

interface Props {
  pontos: PontoEvolucao[];
  chave: "cargaMax" | "um_rm" | "volume";
  titulo: string;
  unidade: string;
}

function dataCurta(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function GraficoEvolucao({ pontos, chave, titulo, unidade }: Props) {
  const dados = pontos.map((p) => ({
    data: dataCurta(p.data),
    valor: chave === "um_rm" ? Math.round(p[chave] * 10) / 10 : p[chave],
  }));

  return (
    <section className="px-5 pt-6">
      <h2 className="text-sm font-semibold text-neutral-300 pb-2">
        {titulo} <span className="text-neutral-500">({unidade})</span>
      </h2>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
            <XAxis dataKey="data" tick={{ fontSize: 11, fill: "#a1a1aa" }} />
            <YAxis tick={{ fontSize: 11, fill: "#a1a1aa" }} width={40} />
            <Tooltip
              contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "#e4e4e7" }}
              formatter={(v: number) => [`${v} ${unidade}`, titulo]}
            />
            <Line type="monotone" dataKey="valor" stroke="#22d3ee" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/evolucao/GraficoEvolucao.tsx
git commit -m "feat(web): GraficoEvolucao — line chart reutilizável (fatia 6)"
```

---

## Task 7: Front — página `ExercicioEvolucaoPage`

**Files:**
- Create: `apps/web/src/routes/ExercicioEvolucaoPage.tsx`

- [ ] **Step 1: Implementar a página**

Create `apps/web/src/routes/ExercicioEvolucaoPage.tsx`:

```tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import type { PeriodoEvolucao } from "@hercules/shared";
import { buscarEvolucao } from "../features/evolucao/evolucao.api.ts";
import { buscarExercicio } from "../features/exercicios/exercicios.api.ts";
import { GraficoEvolucao } from "../features/evolucao/GraficoEvolucao.tsx";
import { telaSimples } from "../lib/ui.ts";

const PERIODOS: { valor: PeriodoEvolucao; rotulo: string }[] = [
  { valor: "1m", rotulo: "1 mês" },
  { valor: "3m", rotulo: "3 meses" },
  { valor: "tudo", rotulo: "Tudo" },
];

export function ExercicioEvolucaoPage() {
  const { id = "" } = useParams();
  const [periodo, setPeriodo] = useState<PeriodoEvolucao>("3m");

  const { data: ex } = useQuery({ queryKey: ["exercicio", id], queryFn: () => buscarExercicio(id) });
  const { data, isLoading, isError } = useQuery({
    queryKey: ["evolucao", id, periodo],
    queryFn: () => buscarEvolucao(id, periodo),
  });

  const semDados = data && data.pontos.length === 0;

  return (
    <main className={telaSimples}>
      <div className="px-5 pt-6">
        <Link to={`/exercicios/${id}`} className="text-sm text-acento">&larr; Voltar</Link>
      </div>
      <h1 className="px-5 pt-4 text-2xl font-bold">Evolução{ex ? ` — ${ex.nome}` : ""}</h1>

      {data?.pr && (
        <div className="mx-5 mt-4 rounded-xl bg-neutral-800/60 px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-neutral-400">Recorde de carga</p>
          <p className="text-xl font-bold">{data.pr.peso} kg <span className="text-neutral-400 text-base font-normal">× {data.pr.reps}</span></p>
        </div>
      )}

      <div className="flex gap-2 px-5 pt-4">
        {PERIODOS.map((p) => (
          <button
            key={p.valor}
            onClick={() => setPeriodo(p.valor)}
            className={`rounded-full px-3 py-1 text-sm ${periodo === p.valor ? "bg-acento text-black" : "bg-neutral-800 text-neutral-300"}`}
          >
            {p.rotulo}
          </button>
        ))}
      </div>

      {isLoading && <p className="px-5 pt-6 text-neutral-400">Carregando...</p>}
      {isError && <p className="px-5 pt-6 text-red-300">Precisa de conexão pra ver a evolução.</p>}
      {semDados && <p className="px-5 pt-6 text-neutral-400">Sem dados ainda. Registre treinos com esse exercício pra ver sua evolução.</p>}

      {data && data.pontos.length > 0 && (
        <div className="pb-12">
          <GraficoEvolucao pontos={data.pontos} chave="cargaMax" titulo="Carga máxima" unidade="kg" />
          <GraficoEvolucao pontos={data.pontos} chave="um_rm" titulo="1RM estimado" unidade="kg" />
          <GraficoEvolucao pontos={data.pontos} chave="volume" titulo="Volume" unidade="kg" />
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros (a página ainda não está roteada, mas deve compilar).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/routes/ExercicioEvolucaoPage.tsx
git commit -m "feat(web): ExercicioEvolucaoPage — PR, período e 3 gráficos (fatia 6)"
```

---

## Task 8: Front — rota + botão de entrada

**Files:**
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/routes/ExercicioDetalhePage.tsx`

- [ ] **Step 1: Registrar a rota**

Modify `apps/web/src/App.tsx`:

Adicionar o import junto dos outros de `./routes/`:

```tsx
import { ExercicioEvolucaoPage } from "./routes/ExercicioEvolucaoPage.tsx";
```

Adicionar a `<Route>` logo após a linha `<Route path="/exercicios/:id" element={<ExercicioDetalhePage />} />`:

```tsx
      <Route path="/exercicios/:id/evolucao" element={<ExercicioEvolucaoPage />} />
```

- [ ] **Step 2: Adicionar o botão "Ver evolução"**

Modify `apps/web/src/routes/ExercicioDetalhePage.tsx` — trocar o bloco `{ex && (...)}` (linhas 21-27) por:

```tsx
      {ex && (
        <>
          <DemoImagens imagens={ex.demoImagens} alt={`Demonstração: ${ex.nome}`} />
          <h1 className="px-5 pt-4 text-2xl font-bold">{ex.nome}</h1>
          <p className="whitespace-pre-line text-sm text-neutral-300 px-5 pt-2 pb-4">{ex.descricao}</p>
          <div className="px-5 pb-10">
            <Link
              to={`/exercicios/${id}/evolucao`}
              className="inline-block rounded-xl bg-acento px-4 py-2 text-sm font-semibold text-black"
            >
              Ver evolução
            </Link>
          </div>
        </>
      )}
```

(`Link` e `id` já estão no escopo do arquivo.)

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/App.tsx apps/web/src/routes/ExercicioDetalhePage.tsx
git commit -m "feat(web): rota /exercicios/:id/evolucao + botão Ver evolução (fatia 6)"
```

---

## Task 9: Build de produção + verificação do bundle

**Files:** nenhum (verificação)

- [ ] **Step 1: Build do web**

Run: `cd apps/web && pnpm build`
Expected: `tsc --noEmit && vite build` conclui sem erro. Anotar o tamanho do maior chunk JS no output do Vite.

- [ ] **Step 2: Avaliar peso do Recharts**

Se o chunk principal passar de ~600 kB (aviso do Vite), considerar lazy-load da página:
em `App.tsx`, trocar o import direto por `const ExercicioEvolucaoPage = lazy(() => import("./routes/ExercicioEvolucaoPage.tsx").then((m) => ({ default: m.ExercicioEvolucaoPage })))` e envolver `<Routes>` num `<Suspense fallback={...}>`. **Só fazer se o aviso aparecer** — caso contrário, deixar como está (YAGNI).

- [ ] **Step 3: Commit (se houve lazy-load)**

```bash
git add apps/web/src/App.tsx
git commit -m "perf(web): lazy-load da página de evolução (recharts fora do bundle inicial)"
```

---

## Verificação final (manual, no device/navegador)

Não é um passo de código — checklist pra rodar depois do deploy (ver `RUNBOOK_DEPLOY`):

1. Abrir um exercício já treniado → "Ver evolução" → conferir card de PR e os 3 gráficos.
2. Trocar período (1m / 3m / Tudo) e ver os gráficos atualizarem.
3. Abrir um exercício nunca treinado → estado vazio ("Sem dados ainda…").
4. Conferir que séries de aquecimento não alteram PR nem gráficos.
