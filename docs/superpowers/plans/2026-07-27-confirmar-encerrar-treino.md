# Confirmação para encerrar treino (botão do rodapé) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O botão fixo "Concluir treino" no rodapé de `SessaoPage` passa a abrir um modal de confirmação ("Encerrar o treino?", com "Faltam N séries" quando houver pendentes) em vez de encerrar a sessão direto ao clicar.

**Architecture:** Extrai a contagem de séries pendentes pra um módulo puro `apps/web/src/features/sessao/series-pendentes.ts` (mesmo padrão de `serie-edicao.ts`: lógica isolada, testada com `node:test`). `SessaoPage` ganha um novo estado `confirmarEncerrar` e um modal no mesmo padrão visual do `sugerirConcluir` já existente.

**Tech Stack:** React 19 + TypeScript, `@tanstack/react-query`, `node:test` (via `tsx`), pnpm workspace.

**Spec:** [[docs/superpowers/specs/2026-07-27-confirmar-encerrar-treino-design.md]]

---

### Task 1: Módulo puro `series-pendentes.ts`

**Files:**
- Create: `apps/web/src/features/sessao/series-pendentes.ts`
- Test: `apps/web/src/features/sessao/series-pendentes.test.ts`

- [ ] **Step 1: Escrever o teste (vai falhar — o módulo ainda não existe)**

Criar `apps/web/src/features/sessao/series-pendentes.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { contarSeriesPendentes } from "./series-pendentes.ts";
import type { ExercicioSessao, SerieRegistrada } from "@hercules/shared";

function serie(id: string, concluida: boolean): SerieRegistrada {
  return { id, numSerie: 1, repsAlvo: "", reps: null, peso: null, rpe: null, aquecimento: false, concluida };
}

function exercicio(series: SerieRegistrada[]): ExercicioSessao {
  return {
    rotinaExercicioId: "re1",
    exercicioId: "ex1",
    descansoSeg: 90,
    exercicio: { id: "ex1", nome: "Supino", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" },
    series,
    ultimaVez: [],
  };
}

test("contarSeriesPendentes: sem exercícios -> 0", () => {
  assert.equal(contarSeriesPendentes([], {}), 0);
});

test("contarSeriesPendentes: todas concluídas no servidor -> 0", () => {
  const exs = [exercicio([serie("a", true), serie("b", true)])];
  assert.equal(contarSeriesPendentes(exs, {}), 0);
});

test("contarSeriesPendentes: nenhuma concluída -> total de séries", () => {
  const exs = [exercicio([serie("a", false), serie("b", false), serie("c", false)])];
  assert.equal(contarSeriesPendentes(exs, {}), 3);
});

test("contarSeriesPendentes: 'feitas' local marcando true sobrescreve concluida=false do servidor", () => {
  const exs = [exercicio([serie("a", false), serie("b", false)])];
  assert.equal(contarSeriesPendentes(exs, { a: true }), 1);
});

test("contarSeriesPendentes: 'feitas' local marcando false sobrescreve concluida=true do servidor", () => {
  const exs = [exercicio([serie("a", true)])];
  assert.equal(contarSeriesPendentes(exs, { a: false }), 1);
});

test("contarSeriesPendentes: soma entre múltiplos exercícios", () => {
  const exs = [exercicio([serie("a", true), serie("b", false)]), exercicio([serie("c", false)])];
  assert.equal(contarSeriesPendentes(exs, {}), 2);
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `cd apps/web && npx tsx src/features/sessao/series-pendentes.test.ts`
Expected: erro `Cannot find module './series-pendentes.ts'` (ou equivalente) — o arquivo de implementação ainda não existe.

- [ ] **Step 3: Implementar `series-pendentes.ts`**

Criar `apps/web/src/features/sessao/series-pendentes.ts`:

```ts
// Conta quantas séries da sessão ainda não foram marcadas como concluídas — usado no
// modal de confirmação de "Concluir treino" (mostra "Faltam N séries" só quando N > 0).
// `feitas` é o estado local de SessaoPage (fallback: o que veio do servidor em `concluida`),
// mesma regra já usada em `descansarApos`.
import type { ExercicioSessao } from "@hercules/shared";

export function contarSeriesPendentes(exercicios: ExercicioSessao[], feitas: Record<string, boolean>): number {
  return exercicios.flatMap((e) => e.series).filter((s) => !(feitas[s.id] ?? s.concluida)).length;
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `cd apps/web && npx tsx src/features/sessao/series-pendentes.test.ts`
Expected: `ℹ tests 6` / `ℹ pass 6` / `ℹ fail 0`

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/sessao/series-pendentes.ts apps/web/src/features/sessao/series-pendentes.test.ts
git commit -m "feat(sessao): módulo puro de contagem de séries pendentes"
```

---

### Task 2: Modal de confirmação no `SessaoPage`

**Files:**
- Modify: `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Import**

Logo abaixo do import de `serie-edicao.ts` (linha 12), acrescentar:

```tsx
import { contarSeriesPendentes } from "../features/sessao/series-pendentes.ts";
```

- [ ] **Step 2: Novo estado**

Trocar:

```tsx
  const [sugerirConcluir, setSugerirConcluir] = useState(false);
```

por:

```tsx
  const [sugerirConcluir, setSugerirConcluir] = useState(false);
  const [confirmarEncerrar, setConfirmarEncerrar] = useState(false);
```

- [ ] **Step 3: Contar pendentes (depois da guarda `!sessao`, onde `total` já é calculado)**

Trocar:

```tsx
  const total = sessao.exercicios.length;
  const ex = sessao.exercicios[Math.min(idx, Math.max(0, total - 1))];
```

por:

```tsx
  const total = sessao.exercicios.length;
  const pendentes = contarSeriesPendentes(sessao.exercicios, feitas);
  const ex = sessao.exercicios[Math.min(idx, Math.max(0, total - 1))];
```

- [ ] **Step 4: Modal de confirmação (logo após o modal `sugerirConcluir`, antes do bloco `resumo`)**

Trocar:

```tsx
      {sugerirConcluir && !resumo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>💪</p>
            <h2 className="mt-2 font-display text-2xl uppercase tracking-wide text-acento">Terminou o treino?</h2>
            <p className="mt-1 text-neutral-400">Você marcou todas as séries.</p>
            <button type="button" onClick={() => { setSugerirConcluir(false); fila.enfileirarConcluir(id); }} className={`${btnPrimario} mt-6`}>Concluir treino</button>
            <button type="button" onClick={() => setSugerirConcluir(false)} className="mt-3 w-full rounded-full border border-neutral-700 py-3 font-bold text-neutral-300">Continuar treinando</button>
          </div>
        </div>
      )}

      {resumo && (
```

por:

```tsx
      {sugerirConcluir && !resumo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>💪</p>
            <h2 className="mt-2 font-display text-2xl uppercase tracking-wide text-acento">Terminou o treino?</h2>
            <p className="mt-1 text-neutral-400">Você marcou todas as séries.</p>
            <button type="button" onClick={() => { setSugerirConcluir(false); fila.enfileirarConcluir(id); }} className={`${btnPrimario} mt-6`}>Concluir treino</button>
            <button type="button" onClick={() => setSugerirConcluir(false)} className="mt-3 w-full rounded-full border border-neutral-700 py-3 font-bold text-neutral-300">Continuar treinando</button>
          </div>
        </div>
      )}

      {confirmarEncerrar && !resumo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>🏁</p>
            <h2 className="mt-2 font-display text-2xl uppercase tracking-wide text-acento">Encerrar o treino?</h2>
            {pendentes > 0 && <p className="mt-1 text-neutral-400">Faltam {pendentes} séries.</p>}
            <button type="button" onClick={() => { setConfirmarEncerrar(false); fila.enfileirarConcluir(id); }} className={`${btnPrimario} mt-6`}>Encerrar treino</button>
            <button type="button" onClick={() => setConfirmarEncerrar(false)} className="mt-3 w-full rounded-full border border-neutral-700 py-3 font-bold text-neutral-300">Continuar treinando</button>
          </div>
        </div>
      )}

      {resumo && (
```

- [ ] **Step 5: Ligar o botão do rodapé ao modal**

Trocar:

```tsx
        <button type="button" onClick={() => fila.enfileirarConcluir(id)} className={`${btnPrimario} flex-1`}>Concluir treino</button>
```

por:

```tsx
        <button type="button" onClick={() => setConfirmarEncerrar(true)} className={`${btnPrimario} flex-1`}>Concluir treino</button>
```

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @hercules/web typecheck`
Expected: sem erros.

- [ ] **Step 7: Build**

Run: `pnpm --filter @hercules/web build`
Expected: build completa sem erros.

- [ ] **Step 8: Teste manual (dev server)**

Run: `pnpm dev:web` (e `pnpm dev:api` numa outra aba, se a API local não estiver rodando)

Roteiro no navegador:
1. Iniciar um treino, sem marcar nenhuma série. Clicar em "Concluir treino" no rodapé → abre o modal "Encerrar o treino?" com "Faltam N séries" (N = total de séries do treino).
2. Clicar em "Continuar treinando" → modal fecha, sessão continua em andamento (nenhuma chamada de conclusão disparada).
3. Clicar em "Concluir treino" no rodapé de novo, agora clicar em "Encerrar treino" → modal fecha e a tela de resumo ("Treino concluído!") aparece normalmente.
4. Em outro treino, marcar todas as séries como feitas → o modal automático "Terminou o treino?" aparece (comportamento antigo, inalterado); clicar "Continuar treinando" nele, depois clicar no botão do rodapé → o novo modal "Encerrar o treino?" abre **sem** a linha "Faltam N séries" (porque não há pendentes).

Ctrl+C nos dois processos ao terminar.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(sessao): confirmação ao encerrar treino pelo botão do rodapé"
```

---

## Fora de escopo (não fazer aqui)

- O modal automático "Terminou o treino?" (`sugerirConcluir`) — não muda, já é sua própria confirmação.
- O botão "Descartar" — sem confirmação hoje, não foi pedido.
- Deploy pra VM — fica pra quando o Angelo pedir (roteiro em [[RUNBOOK_DEPLOY]] do Hércules, sempre via `scripts/deploy.ps1`).
