# Fichas: dias da semana + próxima ficha — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans. Steps usam checkbox (`- [ ]`).

**Goal:** Uma ficha pode ser marcada para vários dias da semana, e a home mostra como "próxima ficha" a de hoje (se houver) ou a seguinte na rotação ao último treino.

**Architecture:** `rotinas.dia_semana TEXT` vira `dias_semana SMALLINT[]` (índices 0–6, 0=dom). Editor com 7 toggles. Home escolhe a próxima via função pura `proximaFicha`. Sem novos endpoints (reusa PATCH/GET de rotinas + GET de sessões concluídas).

**Tech Stack:** Fastify + pg (migration SQL), React + Vite, smokes via tsx.

**Spec:** `docs/superpowers/specs/2026-06-16-fichas-dias-e-proxima.md`

---

## Task 1: Migration `dias_semana`

**Files:** Create `apps/api/migrations/<timestamp>_dias-semana.sql` (timestamp em ms, > `1781541151776`).

- [ ] **Step 1: Escrever a migration**

```sql
-- Up Migration
-- Ficha passa a ter MULTIPLOS dias (0=domingo .. 6=sabado), antes era texto livre unico.
ALTER TABLE rotinas ADD COLUMN dias_semana SMALLINT[] NOT NULL DEFAULT '{}';

-- Backfill best-effort: mapeia o prefixo do texto antigo para o indice.
UPDATE rotinas SET dias_semana = ARRAY[d.idx]::smallint[]
FROM (VALUES ('dom',0),('seg',1),('ter',2),('qua',3),('qui',4),('sex',5),('sab',6),('sáb',6)) AS d(prefixo, idx)
WHERE rotinas.dia_semana IS NOT NULL AND lower(rotinas.dia_semana) LIKE d.prefixo || '%';

ALTER TABLE rotinas DROP COLUMN dia_semana;

-- Down Migration
ALTER TABLE rotinas ADD COLUMN dia_semana TEXT;
ALTER TABLE rotinas DROP COLUMN dias_semana;
```

- [ ] **Step 2: Aplicar no dev**

Run: `cd apps/api && corepack pnpm migrate:up`
Expected: "Migrations complete!".

- [ ] **Step 3: Commit**

```bash
git add apps/api/migrations/*_dias-semana.sql
git commit -m "feat(db): rotinas.dias_semana (multiplos dias)"
```

---

## Task 2: Tipos compartilhados

**Files:** Modify `packages/shared/src/index.ts`.

- [ ] **Step 1: Trocar o tipo** — em `Rotina`, trocar `diaSemana: string | null;` por `diasSemana: number[];`; em `RotinaInput`, trocar `diaSemana?: string | null;` por `diasSemana?: number[];`.

- [ ] **Step 2: Typecheck do shared**

Run: `cd packages/shared && npm run typecheck`
Expected: sem erros (os erros de uso em api/web são resolvidos nas próximas tasks).

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/index.ts
git commit -m "feat(shared): Rotina.diasSemana (number[])"
```

---

## Task 3: Backend (db + rota)

**Files:** Modify `apps/api/src/db/rotinas.ts`, `apps/api/src/routes/rotinas.ts`.

- [ ] **Step 1: `db/rotinas.ts`** — no `RotinaRow`, trocar `dia_semana: string | null;` por `dias_semana: number[];`. No `toRotina`, trocar `diaSemana: r.dia_semana` por `diasSemana: r.dias_semana`. No `COLS`, trocar `dia_semana` por `dias_semana`. Em `criar`, incluir `dias_semana` no INSERT com `input.diasSemana ?? []`. Em `atualizar`, trocar a linha do COALESCE de `dia_semana` por `dias_semana = COALESCE($5, dias_semana)` e passar `patch.diasSemana ?? null`. Ajustar a assinatura dos patches de `diaSemana?: string | null` para `diasSemana?: number[]`.

- [ ] **Step 2: `routes/rotinas.ts`** — no `POST` e no `PATCH /rotinas/:id`, trocar `diaSemana` por `diasSemana`. Validar no PATCH: se `diasSemana` veio, deve ser array de inteiros entre 0 e 6 (dedup); senão `400`:

```ts
function diasValidos(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v)];
  if (out.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return null;
  return out as number[];
}
```
Use no handler: se `body.diasSemana !== undefined`, `const dias = diasValidos(body.diasSemana); if (!dias) return reply.code(400).send({ error: "diasSemana inválido" });` e passe `dias` ao db.

- [ ] **Step 3: Estender o smoke** — em `apps/api/scripts/smoke-rotinas.ts`, após criar/atualizar uma rotina, enviar `PATCH .../rotinas/:id { diasSemana: [1,3,5] }` (com cookie já usado no smoke) e conferir no `GET` que `diasSemana` voltou `[1,3,5]`; e que `{ diasSemana: [7] }` → 400.

- [ ] **Step 4: Validar**

Run: `cd apps/api && npm run typecheck && npm run smoke:rotinas`
Expected: typecheck limpo; "TODOS OS CHECKS PASSARAM".

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/db/rotinas.ts apps/api/src/routes/rotinas.ts apps/api/scripts/smoke-rotinas.ts
git commit -m "feat(rotinas): diasSemana no backend + validacao"
```

---

## Task 4: Função pura `proximaFicha` + `rotulosDias`

**Files:** Create `apps/web/src/lib/proxima-ficha.ts`, `apps/web/scripts/test-proxima-ficha.ts`. Modify `apps/web/package.json` (script).

- [ ] **Step 1: Teste que falha** — `apps/web/scripts/test-proxima-ficha.ts`

```ts
import assert from "node:assert/strict";
import { proximaFicha, rotulosDias } from "../src/lib/proxima-ficha.ts";
let ok = 0;
function t(n: string, fn: () => void): void { try { fn(); ok++; console.log("OK  ", n); } catch (e) { console.log("FALHA", n, (e as Error).message); process.exitCode = 1; } }

const R = (id: string, posicao: number, diasSemana: number[]) => ({ id, posicao, diasSemana });
const A = R("a", 0, [1]), B = R("b", 1, [3]), C = R("c", 2, [5]);

t("dia de hoje com ficha marcada -> a de hoje", () => {
  assert.equal(proximaFicha([A, B, C], [], 3)?.id, "b"); // hoje=qua -> B
});
t("varias no mesmo dia -> primeira por posicao", () => {
  const X = R("x", 5, [3]);
  assert.equal(proximaFicha([X, B], [], 3)?.id, "b"); // B posicao 1 < X posicao 5
});
t("sem ficha de hoje -> seguinte ao ultimo treino", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "a", concluidaEm: "2026-06-15T10:00:00Z" }], 2)?.id, "b"); // hoje=ter (ninguem), ultimo=A -> B
});
t("ultimo treino na ultima ficha -> circular pra primeira", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "c", concluidaEm: "x" }], 2)?.id, "a");
});
t("nunca treinou e sem ficha de hoje -> primeira", () => {
  assert.equal(proximaFicha([A, B, C], [], 2)?.id, "a");
});
t("ficha do ultimo treino apagada -> primeira", () => {
  assert.equal(proximaFicha([A, B, C], [{ rotinaId: "zzz", concluidaEm: "x" }], 2)?.id, "a");
});
t("rotulosDias formata", () => {
  assert.equal(rotulosDias([1, 3, 5]), "Seg · Qua · Sex");
  assert.equal(rotulosDias([]), "");
});
console.log(`\n${ok} OK`);
```

- [ ] **Step 2: Rodar e ver falhar** — `cd apps/web && npx tsx scripts/test-proxima-ficha.ts` (módulo não existe).

- [ ] **Step 3: Implementar** — `apps/web/src/lib/proxima-ficha.ts`

```ts
const ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function rotulosDias(dias: number[]): string {
  return [...dias].sort((a, b) => a - b).map((d) => ABREV[d]).filter(Boolean).join(" · ");
}

// Próxima ficha na home: a marcada pra hoje (primeira por posição) ou, na falta,
// a seguinte na ordem à do último treino (circular). Fallback: a primeira ficha.
export function proximaFicha<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number,
): T | null {
  const ordenadas = [...rotinas].sort((a, b) => a.posicao - b.posicao);
  if (ordenadas.length === 0) return null;

  const deHoje = ordenadas.filter((r) => r.diasSemana.includes(hoje));
  if (deHoje.length > 0) return deHoje[0]!;

  const ultima = sessoesConcluidas[0];
  if (ultima?.rotinaId) {
    const i = ordenadas.findIndex((r) => r.id === ultima.rotinaId);
    if (i >= 0) return ordenadas[(i + 1) % ordenadas.length]!;
  }
  return ordenadas[0]!;
}
```

- [ ] **Step 4: Rodar e ver passar** — `cd apps/web && npx tsx scripts/test-proxima-ficha.ts` (7 OK). Adicionar `"test:proxima": "tsx scripts/test-proxima-ficha.ts"` em `apps/web/package.json`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/proxima-ficha.ts apps/web/scripts/test-proxima-ficha.ts apps/web/package.json
git commit -m "feat(web): logica pura de proxima ficha + rotulos de dias"
```

---

## Task 5: Editor da ficha (toggles de dias)

**Files:** Modify `apps/web/src/routes/RotinaEditorPage.tsx`.

- [ ] **Step 1: Substituir o campo "Dia"** (input de texto) por 7 toggles. Importe `rotulosDias` não é necessário aqui; use rótulos curtos inline. Estado: derive de `rotina.diasSemana`. Ao alternar um dia, calcule o novo array e chame `atualizarRotina(id, { diasSemana: novo }).then(invalidar)`:

```tsx
const DIAS = ["D", "S", "T", "Q", "Q", "S", "S"]; // dom..sab
// ...no JSX, no lugar do <label> "Dia":
<div className="mt-2">
  <span className="text-xs text-neutral-400">Dias</span>
  <div className="mt-1 flex gap-1">
    {DIAS.map((rotulo, dia) => {
      const ativo = rotina.diasSemana.includes(dia);
      return (
        <button key={dia} type="button"
          onClick={() => {
            const novo = ativo ? rotina.diasSemana.filter((d) => d !== dia) : [...rotina.diasSemana, dia];
            void atualizarRotina(id, { diasSemana: novo.sort((a, b) => a - b) }).then(invalidar);
          }}
          className={`h-9 w-9 rounded-full text-sm font-semibold ${ativo ? "bg-acento text-black" : "bg-neutral-800 text-neutral-400"}`}>
          {rotulo}
        </button>
      );
    })}
  </div>
</div>
```

- [ ] **Step 2: Typecheck + build**

Run: `cd apps/web && npm run typecheck`
Expected: limpo (qualquer uso restante de `diaSemana` aparece aqui ou na home — corrigir).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/routes/RotinaEditorPage.tsx
git commit -m "feat(web): editor de ficha com toggles de dias da semana"
```

---

## Task 6: Home — próxima ficha + exibição dos dias

**Files:** Modify `apps/web/src/routes/FichasPage.tsx`.

- [ ] **Step 1: Usar a lógica** — importar `listarSessoesConcluidas` (de `../features/sessao/sessao.api.ts`), `proximaFicha` e `rotulosDias` (de `../lib/proxima-ficha.ts`). Adicionar `const { data: concluidas } = useQuery({ queryKey: ["sessoes"], queryFn: listarSessoesConcluidas });`. Trocar `const proxima = rotinas?.[0];` por:

```tsx
const proxima = proximaFicha(rotinas ?? [], concluidas ?? [], new Date().getDay());
```

- [ ] **Step 2: Exibir os dias** — no card "PRÓXIMA FICHA" e nos itens da lista "SUAS FICHAS", trocar a exibição de `diaSemana` por: `{r.diasSemana.length > 0 && <p className="text-sm text-neutral-500">{rotulosDias(r.diasSemana)}</p>}` (e o equivalente `proxima.diasSemana` no card).

- [ ] **Step 3: Typecheck + build**

Run: `cd apps/web && npm run typecheck && corepack pnpm build`
Expected: limpos (nenhum `diaSemana` remanescente).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/routes/FichasPage.tsx
git commit -m "feat(web): home mostra proxima ficha (dia/rotacao) + dias da ficha"
```

---

## Task 7: Validação final + deploy

- [ ] **Step 1:** `cd <repo> && corepack pnpm -r build`; depois `cd apps/api && node dist/server.js` (sobe? `/health` ok? Ctrl-C) — sem `ERR_MODULE_NOT_FOUND`.
- [ ] **Step 2:** `cd apps/web && npm run test:proxima && npm run test:timer && npm run test:fila`; `cd apps/api && npm run smoke:rotinas && npm run smoke:auth` — todos verdes.
- [ ] **Step 3:** commit/push pendentes; deploy `& "$env:TEMP\deploy-hercules-host.ps1"`; conferir `HEALTH OK`.
- [ ] **Step 4:** atualizar HANDOFF/pedidos.

---

## Self-review

- **Cobertura da spec:** §2 modelo → Task 1+2; §3 backend → Task 3; §4 frontend editor → Task 5, home → Task 6; §5 lógica pura → Task 4; §6 testes → Tasks 3/4/7. Sem gaps.
- **Consistência de nomes:** `diasSemana` (camel) no shared/TS, `dias_semana` (snake) no SQL/Row; `proximaFicha`/`rotulosDias` usados igual em todas as tasks.
- **Sem placeholders:** todos os steps têm código/comandos concretos.
