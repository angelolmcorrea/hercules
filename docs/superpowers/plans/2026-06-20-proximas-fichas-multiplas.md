# Próximas Fichas Múltiplas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A home do Hércules passa a exibir um card "PRÓXIMA FICHA" por ficha marcada pra hoje (em ordem de posição), em vez de só a primeira.

**Architecture:** Mudança puramente de apresentação. A função pura `proximaFicha` (retorna `T | null`) vira `proximasFichas` (retorna `T[]`): quando há fichas marcadas pra hoje, devolve todas; senão, devolve um array de 1 (rotação/fallback). `FichasPage` mapeia esse array em cards; o botão "Iniciar Treino" abre `proximas[0]`. Sem backend, migration ou `shared`.

**Tech Stack:** React 19 + Vite + TypeScript; testes via `tsx` (script Node com `node:assert`). Comandos rodam de `apps/web` com `corepack pnpm` (pnpm fora do PATH).

**Spec:** `docs/superpowers/specs/2026-06-20-proximas-fichas-multiplas.md`

---

## File Structure

- `apps/web/src/lib/proxima-ficha.ts` — lógica pura. Renomeia `proximaFicha`→`proximasFichas`, retorno `T[]`. `rotulosDias` intacta.
- `apps/web/src/routes/FichasPage.tsx` — render. Consome `proximasFichas`, mapeia cards.
- `apps/web/scripts/test-proxima-ficha.ts` — testes da lógica pura (adapta + novos casos).

Apenas `proxima-ficha.ts` e `FichasPage.tsx` importam o símbolo (verificado por grep); nada mais referencia `proximaFicha`.

---

## Task 1: Atualizar os testes pra nova API `proximasFichas` (RED)

**Files:**
- Modify: `apps/web/scripts/test-proxima-ficha.ts`

- [ ] **Step 1: Reescrever o arquivo de teste**

Substituir todo o conteúdo de `apps/web/scripts/test-proxima-ficha.ts` por:

```ts
import assert from "node:assert/strict";
import { proximasFichas, rotulosDias } from "../src/lib/proxima-ficha.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

const R = (id: string, posicao: number, diasSemana: number[]) => ({ id, posicao, diasSemana });
const A = R("a", 0, [1]), B = R("b", 1, [3]), C = R("c", 2, [5]);

t("dia de hoje com ficha marcada -> a de hoje", () => {
  assert.equal(proximasFichas([A, B, C], [], 3)[0]?.id, "b"); // hoje=qua -> B
});
t("varias no mesmo dia -> todas em ordem de posicao", () => {
  const X = R("x", 5, [3]);
  assert.deepEqual(proximasFichas([X, B], [], 3).map((f) => f.id), ["b", "x"]); // B posicao 1 antes de X posicao 5
});
t("dia sem fichas -> array de 1 (rotacao)", () => {
  const r = proximasFichas([A, B, C], [{ rotinaId: "a", concluidaEm: "2026-06-15T10:00:00Z" }], 2); // hoje=ter (ninguem)
  assert.equal(r.length, 1);
  assert.equal(r[0]?.id, "b"); // ultimo=A -> seguinte B
});
t("ultimo treino na ultima ficha -> circular pra primeira", () => {
  assert.equal(proximasFichas([A, B, C], [{ rotinaId: "c", concluidaEm: "x" }], 2)[0]?.id, "a");
});
t("nunca treinou e sem ficha de hoje -> primeira", () => {
  assert.equal(proximasFichas([A, B, C], [], 2)[0]?.id, "a");
});
t("ficha do ultimo treino apagada -> primeira", () => {
  assert.equal(proximasFichas([A, B, C], [{ rotinaId: "zzz", concluidaEm: "x" }], 2)[0]?.id, "a");
});
t("sem rotinas -> array vazio", () => {
  assert.deepEqual(proximasFichas([], [], 2), []);
});
t("rotulosDias formata", () => {
  assert.equal(rotulosDias([1, 3, 5]), "Seg · Qua · Sex");
  assert.equal(rotulosDias([]), "");
});
console.log(`\n${ok} OK`);
```

- [ ] **Step 2: Rodar os testes e confirmar que FALHAM**

Run (de `apps/web`): `corepack pnpm test:proxima`
Expected: FALHA — `proximasFichas` ainda não existe (import quebra / "does not provide an export named 'proximasFichas'"). Os asserts não chegam a passar.

- [ ] **Step 3: Commit**

```bash
git add apps/web/scripts/test-proxima-ficha.ts
git commit -m "test: proximasFichas retorna todas as fichas de hoje (RED)"
```

---

## Task 2: Trocar `proximaFicha` por `proximasFichas` na lógica pura (GREEN)

**Files:**
- Modify: `apps/web/src/lib/proxima-ficha.ts`

- [ ] **Step 1: Reescrever a função**

Substituir, em `apps/web/src/lib/proxima-ficha.ts`, o bloco do comentário + `export function proximaFicha...` (linhas 7–26) por:

```ts
// Próximas fichas na home: TODAS as marcadas pra hoje (ordem de posição);
// na falta, a seguinte na rotação à do último treino (circular). Fallback: a primeira.
export function proximasFichas<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number,
): T[] {
  const ordenadas = [...rotinas].sort((a, b) => a.posicao - b.posicao);
  if (ordenadas.length === 0) return [];

  const deHoje = ordenadas.filter((r) => r.diasSemana.includes(hoje));
  if (deHoje.length > 0) return deHoje;

  const ultima = sessoesConcluidas[0];
  if (ultima?.rotinaId) {
    const i = ordenadas.findIndex((r) => r.id === ultima.rotinaId);
    if (i >= 0) return [ordenadas[(i + 1) % ordenadas.length]!];
  }
  return [ordenadas[0]!];
}
```

A função `rotulosDias` (linhas 1–5) e a constante `ABREV` ficam **inalteradas**.

- [ ] **Step 2: Rodar os testes e confirmar que PASSAM**

Run (de `apps/web`): `corepack pnpm test:proxima`
Expected: PASS — `8 OK`, sem nenhuma linha "FALHA".

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/proxima-ficha.ts
git commit -m "feat: proximasFichas retorna todas as fichas de hoje"
```

---

## Task 3: Renderizar lista de cards na home

**Files:**
- Modify: `apps/web/src/routes/FichasPage.tsx`

- [ ] **Step 1: Atualizar o import**

Em `apps/web/src/routes/FichasPage.tsx` linha 5, trocar:

```ts
import { proximaFicha, rotulosDias } from "../lib/proxima-ficha.ts";
```

por:

```ts
import { proximasFichas, rotulosDias } from "../lib/proxima-ficha.ts";
```

- [ ] **Step 2: Calcular o array**

Trocar a linha 22:

```ts
  const proxima = proximaFicha(rotinas ?? [], concluidas ?? [], new Date().getDay());
```

por:

```ts
  const proximas = proximasFichas(rotinas ?? [], concluidas ?? [], new Date().getDay());
```

- [ ] **Step 3: Botão "Iniciar Treino" abre a primeira**

Trocar o `<button>` do bloco `else` (linha 38):

```tsx
          <button type="button" onClick={() => { if (proxima) nav(`/rotinas/${proxima.id}`); }} disabled={!proxima} className="block w-full rounded-3xl bg-acento p-5 text-left text-black shadow-lg shadow-black/50 disabled:opacity-50">
```

por:

```tsx
          <button type="button" onClick={() => { const p = proximas[0]; if (p) nav(`/rotinas/${p.id}`); }} disabled={proximas.length === 0} className="block w-full rounded-3xl bg-acento p-5 text-left text-black shadow-lg shadow-black/50 disabled:opacity-50">
```

- [ ] **Step 4: Transformar o card único em lista de cards**

Trocar o bloco inteiro da seção "PROXIMA FICHA" (linhas 45–54):

```tsx
      {proxima && !ativa && (
        <section className="px-5 pt-5">
          <Link to={`/rotinas/${proxima.id}`} className={`${card} block p-5`}>
            <p className="text-sm font-semibold text-acento">PROXIMA FICHA</p>
            <p className="mt-2 font-display text-4xl">{String((proxima.posicao ?? 0) + 1).padStart(2, "0")}</p>
            <p className="mt-1 text-neutral-300">{proxima.nome}</p>
            {proxima.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(proxima.diasSemana)}</p>}
          </Link>
        </section>
      )}
```

por:

```tsx
      {proximas.length > 0 && !ativa && (
        <section className="flex flex-col gap-2 px-5 pt-5">
          {proximas.map((p) => (
            <Link key={p.id} to={`/rotinas/${p.id}`} className={`${card} block p-5`}>
              <p className="text-sm font-semibold text-acento">PROXIMA FICHA</p>
              <p className="mt-2 font-display text-4xl">{String((p.posicao ?? 0) + 1).padStart(2, "0")}</p>
              <p className="mt-1 text-neutral-300">{p.nome}</p>
              {p.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(p.diasSemana)}</p>}
            </Link>
          ))}
        </section>
      )}
```

- [ ] **Step 5: Typecheck**

Run (de `apps/web`): `corepack pnpm typecheck`
Expected: sem erros (exit 0). Nenhuma referência remanescente a `proxima` ou `proximaFicha`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/routes/FichasPage.tsx
git commit -m "feat: home lista um card por ficha marcada pra hoje"
```

---

## Task 4: Verificação final (build + testes)

**Files:** nenhum (só verificação).

- [ ] **Step 1: Rodar os testes da lógica pura**

Run (de `apps/web`): `corepack pnpm test:proxima`
Expected: `8 OK`, sem "FALHA".

- [ ] **Step 2: Build de produção do web (inclui typecheck)**

Run (de `apps/web`): `corepack pnpm build`
Expected: `tsc --noEmit` sem erros + `vite build` conclui (bundle gerado em `dist/`), sem erro.

- [ ] **Step 3: Confirmar que não sobrou referência ao símbolo antigo**

Run (da raiz do repo): `git grep -n "proximaFicha\b" -- apps/web` (ou Grep por `proximaFicha\b`)
Expected: nenhum resultado (só `proximasFichas`).

Deploy (rebuild do front via `corepack pnpm`, conforme RUNBOOK) e validação visual no device ficam com o Angelo — fora do escopo deste plano.
