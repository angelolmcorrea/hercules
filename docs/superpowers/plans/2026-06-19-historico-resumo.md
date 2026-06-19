# Histórico — resumo + versão completa — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O detalhe de um treino no histórico abre em resumo (stats + exercícios com melhor série) e revela as tabelas editáveis sob demanda.

**Architecture:** Backend expõe `concluidaEm` na `SessaoExecucao` (pra duração). Front calcula o resumo com funções puras e a `SessaoDetalhePage` alterna entre resumo e versão completa.

**Tech Stack:** Fastify + `pg`, TypeScript (node:test), React + React Query.

Spec: `docs/superpowers/specs/2026-06-19-historico-resumo-design.md`

**Ambiente:** `pnpm` fora do PATH → `corepack pnpm` / `npx`. Testes puros do web: `cd apps/web && npx tsx --test <arquivo>`. Typecheck: `npx tsc --noEmit` por pacote. Smokes: `cd apps/api && npx tsx scripts/smoke-sessao.ts`. Banco `hercules_dev` de pé, usuário `angelo`/`142536`. Branch `master` (consentido).

---

## Task 1: Backend — `concluidaEm` na `SessaoExecucao`

**Files:**
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/api/src/db/sessoes.ts`

- [ ] **Step 1: Tipo no shared**

Modify `packages/shared/src/index.ts` — na interface `SessaoExecucao`, adicionar após `iniciadaEm`:

```ts
  concluidaEm?: string | null; // ISO; preenchido só em sessão concluída (histórico)
```

- [ ] **Step 2: `SessaoRow` + query carregam `concluida_em`**

Modify `apps/api/src/db/sessoes.ts`:

(a) Na interface `SessaoRow` (linha ~80), adicionar:

```ts
  concluida_em: Date | null;
```

(b) Em `buscarSessaoRow` (linha ~173), incluir a coluna no SELECT:

```ts
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em, concluida_em FROM sessoes WHERE id = $1 AND usuario_id = $2`,
```

- [ ] **Step 3: Propagar `concluidaEm` nas duas montagens**

Modify `apps/api/src/db/sessoes.ts`:

(a) Em `montarSessao` (treino em andamento), no objeto retornado, adicionar `concluidaEm: null` (junto de `iniciadaEm`).

(b) Em `montarConcluida` (histórico), no objeto retornado, adicionar:

```ts
    concluidaEm: sessaoRow.concluida_em ? sessaoRow.concluida_em.toISOString() : null,
```

> Atenção: outras montagens de `SessaoExecucao` que usem `SessaoRow` sem `concluida_em` no SELECT vão ter `concluida_em` undefined — confira que só `buscarSessaoRow` alimenta `montarConcluida`. Se alguma outra query montar `SessaoRow`, incluir `concluida_em` nela também (typecheck acusa o campo faltante na interface).

- [ ] **Step 4: Typecheck + smoke**

Run: `cd packages/shared && npx tsc --noEmit` → sem erros.
Run: `cd apps/api && npx tsc --noEmit` → sem erros (vai acusar se alguma query de `SessaoRow` ficou sem `concluida_em`; corrigir incluindo a coluna).
Run: `cd apps/api && npx tsx scripts/smoke-sessao.ts` → `TODOS OS CHECKS PASSARAM`.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/index.ts apps/api/src/db/sessoes.ts
git commit -m "feat(api): SessaoExecucao expõe concluidaEm (duração no histórico)"
```

---

## Task 2: Front — cálculo do resumo (puro) + teste

**Files:**
- Create: `apps/web/src/features/historico/resumo.ts`
- Create: `apps/web/src/features/historico/resumo.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/src/features/historico/resumo.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { melhorSerie, resumirTreino } from "./resumo.ts";
import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

const S = (p: Partial<SerieRegistrada>): SerieRegistrada => ({
  id: "x", numSerie: 1, repsAlvo: "", reps: 10, peso: 50, rpe: null, aquecimento: false, concluida: true, ...p,
});
const EX = (nome: string, series: SerieRegistrada[]): ExercicioSessao => ({
  rotinaExercicioId: "re", exercicioId: "e", descansoSeg: 90,
  exercicio: { id: "e", nome, grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" },
  series, ultimaVez: [],
});

test("melhorSerie: maior peso; empate -> mais reps; ignora aquecimento/não-concluída/nulos", () => {
  assert.deepEqual(melhorSerie([S({ peso: 50, reps: 8 }), S({ peso: 60, reps: 5 })]), { peso: 60, reps: 5 });
  assert.deepEqual(melhorSerie([S({ peso: 60, reps: 5 }), S({ peso: 60, reps: 8 })]), { peso: 60, reps: 8 });
  assert.equal(melhorSerie([S({ peso: 100, reps: 3, aquecimento: true }), S({ peso: 40, reps: 10 })])?.peso, 40);
  assert.equal(melhorSerie([S({ concluida: false, peso: 99, reps: 9 })]), null);
  assert.equal(melhorSerie([S({ peso: null, reps: null })]), null);
});

test("resumirTreino: volume e séries das válidas; nSeries = todas; melhor por exercício", () => {
  const r = resumirTreino([
    EX("Supino", [S({ peso: 80, reps: 8 }), S({ peso: 80, reps: 6 }), S({ peso: 50, reps: 12, aquecimento: true })]),
    EX("Crucifixo", [S({ peso: 20, reps: 12 })]),
  ]);
  assert.equal(r.series, 3); // 2 válidas do supino + 1 do crucifixo
  assert.equal(r.volume, 80 * 8 + 80 * 6 + 20 * 12); // aquecimento fora
  assert.equal(r.exercicios[0]!.nSeries, 3); // todas as séries registradas
  assert.deepEqual(r.exercicios[0]!.melhor, { peso: 80, reps: 8 });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx tsx --test src/features/historico/resumo.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `resumo.ts`**

Create `apps/web/src/features/historico/resumo.ts`:

```ts
import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

export interface MelhorSerie { peso: number; reps: number }
export interface ResumoExercicio { nome: string; nSeries: number; melhor: MelhorSerie | null }
export interface ResumoTreinoHist { volume: number; series: number; exercicios: ResumoExercicio[] }

// Série que conta pra volume/recorde: concluída, de trabalho, com peso/reps > 0.
function valida(s: SerieRegistrada): boolean {
  return s.concluida && !s.aquecimento && s.peso != null && s.peso > 0 && s.reps != null && s.reps > 0;
}

export function melhorSerie(series: SerieRegistrada[]): MelhorSerie | null {
  let m: SerieRegistrada | null = null;
  for (const s of series) {
    if (!valida(s)) continue;
    if (m === null || s.peso! > m.peso! || (s.peso === m.peso && s.reps! > m.reps!)) m = s;
  }
  return m ? { peso: m.peso!, reps: m.reps! } : null;
}

export function resumirTreino(exercicios: ExercicioSessao[]): ResumoTreinoHist {
  let volume = 0;
  let series = 0;
  const exs: ResumoExercicio[] = exercicios.map((ex) => {
    const validas = ex.series.filter(valida);
    volume += validas.reduce((acc, s) => acc + s.peso! * s.reps!, 0);
    series += validas.length;
    return { nome: ex.exercicio.nome, nSeries: ex.series.length, melhor: melhorSerie(ex.series) };
  });
  return { volume, series, exercicios: exs };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd apps/web && npx tsx --test src/features/historico/resumo.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/historico/resumo.ts apps/web/src/features/historico/resumo.test.ts
git commit -m "feat(web): resumo.ts — volume/séries/melhor série do treino (puro)"
```

---

## Task 3: Front — `SessaoDetalhePage` com resumo + versão completa

**Files:**
- Modify: `apps/web/src/routes/SessaoDetalhePage.tsx`

- [ ] **Step 1: Imports + estado + duração**

Modify `apps/web/src/routes/SessaoDetalhePage.tsx`:

(a) Acrescentar imports:

```tsx
import { resumirTreino } from "../features/historico/resumo.ts";
import { fmtTempo } from "../lib/formato.ts";
```

(b) Dentro do componente, após obter `sessao` (depois do guard `if (!sessao)`), adicionar:

```tsx
  const [completo, setCompleto] = useState(false);
  const resumo = resumirTreino(sessao.exercicios);
  const duracaoSeg = sessao.concluidaEm
    ? Math.max(0, Math.round((new Date(sessao.concluidaEm).getTime() - new Date(sessao.iniciadaEm).getTime()) / 1000))
    : null;
```

(`useState` já está importado no arquivo.)

- [ ] **Step 2: Renderização condicional resumo/completa**

Modify `SessaoDetalhePage.tsx` — substituir o bloco que renderiza os exercícios (a `<div className="flex flex-col gap-6 px-5 pt-5">...</div>` com o `.map`) por:

```tsx
      {/* Stats topo */}
      <div className="grid grid-cols-3 gap-2 px-5 pt-5">
        {duracaoSeg != null && <StatBox valor={fmtTempo(duracaoSeg)} rotulo="tempo" />}
        <StatBox valor={String(resumo.series)} rotulo="séries" />
        <StatBox valor={Math.round(resumo.volume).toLocaleString("pt-BR")} rotulo="volume (kg)" />
      </div>

      {!completo ? (
        <>
          <div className="flex flex-col gap-3 px-5 pt-6">
            {resumo.exercicios.map((ex, i) => (
              <div key={i} className="border-b border-neutral-800 pb-3 last:border-0">
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-bold">{ex.nome}</span>
                  <span className="text-sm text-neutral-400">{ex.nSeries} série{ex.nSeries === 1 ? "" : "s"}</span>
                </div>
                {ex.melhor && <p className="mt-1 text-sm font-semibold text-acento">Melhor: {ex.melhor.peso} kg × {ex.melhor.reps}</p>}
              </div>
            ))}
            {resumo.exercicios.length === 0 && <p className="text-neutral-400">Sem séries registradas neste treino.</p>}
          </div>
          <div className="px-5 pt-6">
            <button type="button" onClick={() => setCompleto(true)} className="w-full rounded-full border border-acento py-3 font-semibold text-acento">Ver versão completa</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-6 px-5 pt-6">
            {sessao.exercicios.map((ex) => (
              <section key={`${ex.exercicioId}-${ex.rotinaExercicioId ?? ""}`}>
                <h2 className="text-lg font-bold">{ex.exercicio.nome}</h2>
                <table className="mt-2 w-full">
                  <thead>
                    <tr className="text-xs text-neutral-500">
                      <th className="py-1 font-normal">Série</th><th className="py-1 font-normal">Reps</th><th className="py-1 font-normal">Peso</th><th className="py-1 font-normal">RPE</th>
                    </tr>
                  </thead>
                  <tbody>{ex.series.map((s) => <LinhaSerie key={s.id} s={s} />)}</tbody>
                </table>
              </section>
            ))}
            {sessao.exercicios.length === 0 && <p className="text-neutral-400">Sem séries registradas neste treino.</p>}
          </div>
          <div className="px-5 pt-6">
            <button type="button" onClick={() => setCompleto(false)} className="w-full rounded-full border border-neutral-700 py-3 font-semibold text-neutral-300">Ver resumo</button>
          </div>
        </>
      )}
```

- [ ] **Step 3: Componente `StatBox` (reaproveita o visual de stats)**

Modify `SessaoDetalhePage.tsx` — adicionar fora do componente principal (perto de `LinhaSerie`):

```tsx
function StatBox({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className="rounded-2xl bg-neutral-900 py-3 text-center">
      <p className="font-display text-2xl tabular-nums leading-none">{valor}</p>
      <p className="mt-1 text-xs text-neutral-500">{rotulo}</p>
    </div>
  );
}
```

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/routes/SessaoDetalhePage.tsx
git commit -m "feat(web): histórico abre em resumo + botão ver versão completa"
```

---

## Task 4: Verificação final

**Files:** nenhum

- [ ] **Step 1: Testes puros + typecheck monorepo**

Run: `cd apps/web && npx tsx --test src/features/historico/resumo.test.ts` → PASS.
Run (raiz): `corepack pnpm -r typecheck` → shared/api/web Done.

- [ ] **Step 2: Build do web**

Run: `cd apps/web && corepack pnpm build` → sem erro.

---

## Verificação final (manual, device)

1. Abrir um treino concluído no histórico → ver o resumo (tempo/séries/volume + exercícios com melhor série).
2. "Ver versão completa" → tabelas editáveis; editar uma série salva como antes; "Ver resumo" volta.
3. Treino sem `concluidaEm` (caso raro) → não mostra o card de tempo, não quebra.
