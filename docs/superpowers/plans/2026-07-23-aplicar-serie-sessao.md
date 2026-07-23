# Aplicar reps/peso à próximas séries — sessão em andamento — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na tela de sessão ao vivo (`SessaoPage`), ao editar reps ou peso de uma série, mostrar um botão "Aplicar para as próximas séries" que copia o(s) campo(s) editado(s) pras séries seguintes do mesmo exercício naquela sessão — inclusive já concluídas — e persiste cada uma via a fila de salvamento existente.

**Architecture:** Extrai a lógica pura de rastreio+aplicação pra `apps/web/src/features/sessao/serie-edicao.ts` (reaproveita `aplicarCamposAbaixo` de `features/rotinas/series-edit.ts`, já testado). `SessaoPage` deixa de guardar reps/peso/rpe dentro de cada `SerieRow` (useState isolado) e passa a controlá-los, pra poder ler/escrever valores de séries irmãs e enfileirar os patches de cada uma.

**Tech Stack:** React 19 + TypeScript, `@tanstack/react-query`, `node:test` (via `tsx`), pnpm workspace.

**Spec:** [[docs/superpowers/specs/2026-07-23-aplicar-serie-sessao-design.md]]

---

### Task 1: Módulo puro `serie-edicao.ts`

**Files:**
- Create: `apps/web/src/features/sessao/serie-edicao.ts`
- Test: `apps/web/src/features/sessao/serie-edicao.test.ts`

- [ ] **Step 1: Escrever o teste (vai falhar — o módulo ainda não existe)**

Criar `apps/web/src/features/sessao/serie-edicao.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  marcarEdicao,
  podeAplicarAbaixo,
  textoParaNumero,
  aplicarEdicaoAbaixo,
} from "./serie-edicao.ts";
import type { SerieEdit } from "../rotinas/series-edit.ts";

const series: SerieEdit[] = [
  { id: "a", reps: "10", peso: "40" },
  { id: "b", reps: "8", peso: "" },
  { id: "c", reps: "6", peso: "35" },
];

test("marcarEdicao: primeira edição de uma série marca só o campo editado", () => {
  const e = marcarEdicao(null, 0, "reps");
  assert.deepEqual(e, { i: 0, reps: true, peso: false });
});

test("marcarEdicao: editar outro campo da MESMA série soma ao rastreio", () => {
  const e1 = marcarEdicao(null, 0, "reps");
  const e2 = marcarEdicao(e1, 0, "peso");
  assert.deepEqual(e2, { i: 0, reps: true, peso: true });
});

test("marcarEdicao: editar campo de OUTRA série reinicia o rastreio", () => {
  const e1 = marcarEdicao(null, 0, "reps");
  const e2 = marcarEdicao(e1, 1, "peso");
  assert.deepEqual(e2, { i: 1, reps: false, peso: true });
});

test("podeAplicarAbaixo: null nunca mostra o botão", () => {
  assert.equal(podeAplicarAbaixo(null, 3), false);
});

test("podeAplicarAbaixo: última série do exercício não mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 2, reps: true, peso: false }, 3), false);
});

test("podeAplicarAbaixo: série com série abaixo e campo marcado mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 0, reps: true, peso: false }, 3), true);
});

test("podeAplicarAbaixo: nenhum campo marcado não mostra o botão", () => {
  assert.equal(podeAplicarAbaixo({ i: 0, reps: false, peso: false }, 3), false);
});

test("textoParaNumero: vazio vira null, texto numérico vira number", () => {
  assert.equal(textoParaNumero(""), null);
  assert.equal(textoParaNumero("10"), 10);
  assert.equal(textoParaNumero("10.5"), 10.5);
});

test("aplicarEdicaoAbaixo: edição nula devolve a mesma série e nenhum patch", () => {
  const out = aplicarEdicaoAbaixo(series, null);
  assert.equal(out.series, series);
  assert.deepEqual(out.patches, []);
});

test("aplicarEdicaoAbaixo: aplica só reps, gera um patch por série abaixo", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 0, reps: true, peso: false });
  assert.deepEqual(out.series.map((s) => s.reps), ["10", "10", "10"]);
  assert.deepEqual(out.series.map((s) => s.peso), ["40", "", "35"]); // peso intacto
  assert.deepEqual(out.patches, [
    { id: "b", patch: { reps: 10 } },
    { id: "c", patch: { reps: 10 } },
  ]);
});

test("aplicarEdicaoAbaixo: aplica reps e peso juntos", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 0, reps: true, peso: true });
  assert.deepEqual(out.patches, [
    { id: "b", patch: { reps: 10, peso: 40 } },
    { id: "c", patch: { reps: 10, peso: 40 } },
  ]);
});

test("aplicarEdicaoAbaixo: campo vazio na série de origem aplica null abaixo", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 1, reps: false, peso: true });
  assert.deepEqual(out.patches, [{ id: "c", patch: { peso: null } }]);
});

test("aplicarEdicaoAbaixo: não gera patch pra série editada nem pras de cima", () => {
  const out = aplicarEdicaoAbaixo(series, { i: 1, reps: true, peso: false });
  assert.equal(out.patches.some((p) => p.id === "a" || p.id === "b"), false);
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `cd apps/web && npx tsx src/features/sessao/serie-edicao.test.ts`
Expected: erro `Cannot find module './serie-edicao.ts'` (ou equivalente) — o arquivo de implementação ainda não existe.

- [ ] **Step 3: Implementar `serie-edicao.ts`**

Criar `apps/web/src/features/sessao/serie-edicao.ts`:

```ts
// Rastreio + aplicação de "aplicar reps/peso para as próximas séries" na sessão em
// andamento (SessaoPage). Espelha rotinas/series-edit.ts (mesma ideia no editor de
// ficha), mas aqui cada série já é salva individualmente — aplicar também precisa
// devolver os patches a enfileirar, não só o novo array de valores.
import { aplicarCamposAbaixo, type SerieEdit } from "../rotinas/series-edit.ts";
import type { SeriePatch } from "./fila-salvamento.ts";

export type CampoEditavel = "reps" | "peso";

// Índice da série + quais campos foram editados desde a última troca de série/exercício.
export type EdicaoAtual = { i: number; reps: boolean; peso: boolean } | null;

// Texto do input de uma série (reps/peso/rpe), por id — estado controlado pelo pai.
export type ValorSerie = { reps: string; peso: string; rpe: string };

// Marca que `campo` da série `i` foi editado. Editar outro campo da MESMA série soma
// ao rastreio (reps e peso juntos); editar uma série diferente reinicia o rastreio.
export function marcarEdicao(atual: EdicaoAtual, i: number, campo: CampoEditavel): EdicaoAtual {
  if (atual && atual.i === i) return { ...atual, [campo]: true };
  return { i, reps: campo === "reps", peso: campo === "peso" };
}

// Mostra o botão "Aplicar para as próximas séries" só se houver edição rastreada E
// pelo menos uma série abaixo dela.
export function podeAplicarAbaixo(edicao: EdicaoAtual, totalSeries: number): boolean {
  return edicao != null && edicao.i < totalSeries - 1 && (edicao.reps || edicao.peso);
}

// Converte o texto do input pro número salvo no backend (mesma regra usada no blur
// de cada campo): vazio vira null.
export function textoParaNumero(v: string): number | null {
  return v === "" ? null : Number(v);
}

// Aplica os campos rastreados em `edicao` às séries abaixo dela. Devolve o novo array
// de valores (texto, pra atualizar os inputs) e a lista de patches numéricos a
// enfileirar — um por série afetada, só com os campos aplicados.
export function aplicarEdicaoAbaixo(
  series: SerieEdit[],
  edicao: EdicaoAtual,
): { series: SerieEdit[]; patches: Array<{ id: string; patch: SeriePatch }> } {
  if (!edicao) return { series, patches: [] };
  const campos = ([edicao.reps && "reps", edicao.peso && "peso"] as const).filter(Boolean) as CampoEditavel[];
  if (campos.length === 0) return { series, patches: [] };
  const novo = aplicarCamposAbaixo(series, edicao.i, campos);
  const patches = novo
    .filter((_, j) => j > edicao.i)
    .map((s) => ({
      id: s.id,
      patch: Object.fromEntries(campos.map((c) => [c, textoParaNumero(s[c])])) as SeriePatch,
    }));
  return { series: novo, patches };
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `cd apps/web && npx tsx src/features/sessao/serie-edicao.test.ts`
Expected: `ℹ tests 13` / `ℹ pass 13` / `ℹ fail 0`

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/sessao/serie-edicao.ts apps/web/src/features/sessao/serie-edicao.test.ts
git commit -m "feat(sessao): módulo puro de aplicar reps/peso às próximas séries"
```

---

### Task 2: Controlar reps/peso/rpe e ligar o botão no `SessaoPage`

**Files:**
- Modify: `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Imports**

No topo do arquivo, trocar:

```tsx
import { useState, useEffect, lazy, Suspense } from "react";
```

por:

```tsx
import { useState, useEffect, useRef, lazy, Suspense } from "react";
```

E logo abaixo do import de `useFilaSalvamento` (linha `import { useFilaSalvamento } from "../features/sessao/useFilaSalvamento.ts";`), acrescentar:

```tsx
import { marcarEdicao, podeAplicarAbaixo, aplicarEdicaoAbaixo, type EdicaoAtual, type ValorSerie } from "../features/sessao/serie-edicao.ts";
import type { SerieEdit } from "../features/rotinas/series-edit.ts";
```

- [ ] **Step 2: Tornar `SerieRow` controlado**

Substituir a função `SerieRow` inteira (hoje guarda `reps`/`peso`/`rpe` em `useState` próprio):

```tsx
function SerieRow({ s, feita, enfileirar, onToggleFeita, onConcluir, podeRemover, onRemover }: { s: SerieRegistrada; feita: boolean; enfileirar: (id: string, p: SeriePatch) => void; onToggleFeita: (id: string, feita: boolean) => void; onConcluir: (serieId: string) => void; podeRemover: boolean; onRemover: () => void }) {
  const [reps, setReps] = useState(s.reps?.toString() ?? "");
  const [peso, setPeso] = useState(s.peso?.toString() ?? "");
  const [rpe, setRpe] = useState(s.rpe?.toString() ?? "");
  const [aq, setAq] = useState(s.aquecimento);
  const num = (v: string): number | null => (v === "" ? null : Number(v));

  return (
    <tr className={feita ? "bg-acento/10" : ""}>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => setAq((a) => { const nv = !a; enfileirar(s.id, { aquecimento: nv }); return nv; })} className={`text-sm font-semibold ${aq ? "text-acento" : "text-neutral-500"}`} title="aquecimento">
          {aq ? "🔥" : s.numSerie}
        </button>
      </td>
      <td className="px-1 py-1.5"><input value={reps} onChange={(e) => setReps(e.target.value)} onBlur={() => enfileirar(s.id, { reps: num(reps) })} inputMode="numeric" placeholder={s.repsAlvo || "–"} className={cel} /></td>
      <td className="px-1 py-1.5"><input value={peso} onChange={(e) => setPeso(e.target.value)} onBlur={() => enfileirar(s.id, { peso: num(peso) })} inputMode="decimal" placeholder="kg" className={cel} /></td>
      <td className="px-1 py-1.5"><input value={rpe} onChange={(e) => setRpe(e.target.value)} onBlur={() => enfileirar(s.id, { rpe: num(rpe) })} inputMode="decimal" placeholder="–" className={cel} /></td>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => { const nv = !feita; enfileirar(s.id, { peso: num(peso), reps: num(reps), rpe: num(rpe), aquecimento: aq, concluida: nv }); onToggleFeita(s.id, nv); if (nv) onConcluir(s.id); }} className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-lg ${feita ? "bg-acento text-black" : "bg-neutral-700 text-neutral-300"}`} aria-label="concluir série">
          {feita ? "✓" : "○"}
        </button>
      </td>
      <td className="py-1.5 text-center">
        {podeRemover && (
          <button type="button" onClick={onRemover} aria-label="remover série" className="text-neutral-600 hover:text-red-400">✕</button>
        )}
      </td>
    </tr>
  );
}
```

por:

```tsx
function SerieRow({ s, valor, feita, onCampoChange, enfileirar, onToggleFeita, onConcluir, podeRemover, onRemover }: { s: SerieRegistrada; valor: ValorSerie; feita: boolean; onCampoChange: (campo: "reps" | "peso" | "rpe", valor: string) => void; enfileirar: (id: string, p: SeriePatch) => void; onToggleFeita: (id: string, feita: boolean) => void; onConcluir: (serieId: string) => void; podeRemover: boolean; onRemover: () => void }) {
  const [aq, setAq] = useState(s.aquecimento);
  const num = (v: string): number | null => (v === "" ? null : Number(v));
  const { reps, peso, rpe } = valor;

  return (
    <tr className={feita ? "bg-acento/10" : ""}>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => setAq((a) => { const nv = !a; enfileirar(s.id, { aquecimento: nv }); return nv; })} className={`text-sm font-semibold ${aq ? "text-acento" : "text-neutral-500"}`} title="aquecimento">
          {aq ? "🔥" : s.numSerie}
        </button>
      </td>
      <td className="px-1 py-1.5"><input value={reps} onChange={(e) => onCampoChange("reps", e.target.value)} onBlur={() => enfileirar(s.id, { reps: num(reps) })} inputMode="numeric" placeholder={s.repsAlvo || "–"} className={cel} /></td>
      <td className="px-1 py-1.5"><input value={peso} onChange={(e) => onCampoChange("peso", e.target.value)} onBlur={() => enfileirar(s.id, { peso: num(peso) })} inputMode="decimal" placeholder="kg" className={cel} /></td>
      <td className="px-1 py-1.5"><input value={rpe} onChange={(e) => onCampoChange("rpe", e.target.value)} onBlur={() => enfileirar(s.id, { rpe: num(rpe) })} inputMode="decimal" placeholder="–" className={cel} /></td>
      <td className="py-1.5 text-center">
        <button type="button" onClick={() => { const nv = !feita; enfileirar(s.id, { peso: num(peso), reps: num(reps), rpe: num(rpe), aquecimento: aq, concluida: nv }); onToggleFeita(s.id, nv); if (nv) onConcluir(s.id); }} className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-lg ${feita ? "bg-acento text-black" : "bg-neutral-700 text-neutral-300"}`} aria-label="concluir série">
          {feita ? "✓" : "○"}
        </button>
      </td>
      <td className="py-1.5 text-center">
        {podeRemover && (
          <button type="button" onClick={onRemover} aria-label="remover série" className="text-neutral-600 hover:text-red-400">✕</button>
        )}
      </td>
    </tr>
  );
}
```

> Neste ponto o typecheck ainda vai falhar (`SessaoPage` ainda não passa `valor`/`onCampoChange` pro `SerieRow`) — normal, os próximos passos completam a ligação. Não rodar typecheck nem commitar ainda.

- [ ] **Step 3: Novo estado (valores, seed, edicao)**

Na função `SessaoPage`, trocar:

```tsx
  const [descansoEx, setDescansoEx] = useState<Record<string, number>>({});
  // Quais séries estão marcadas como feitas nesta sessão (fallback: o que veio do servidor).
  // Vive no pai pra o botão "Iniciar" poder marcar a próxima série pendente.
  const [feitas, setFeitas] = useState<Record<string, boolean>>({});

  // Restaura um descanso em andamento após reload (página descartada em segundo plano).
  useEffect(() => {
    const d = carregarDescanso();
    if (d && d.fimEm > Date.now()) setDescanso(d);
    else limparDescanso();
  }, []);
```

por:

```tsx
  const [descansoEx, setDescansoEx] = useState<Record<string, number>>({});
  // Quais séries estão marcadas como feitas nesta sessão (fallback: o que veio do servidor).
  // Vive no pai pra o botão "Iniciar" poder marcar a próxima série pendente.
  const [feitas, setFeitas] = useState<Record<string, boolean>>({});
  // Texto dos campos reps/peso/rpe por série, controlado aqui (não em cada SerieRow) —
  // é o que permite "aplicar pra baixo" ler/escrever o valor de séries irmãs.
  const [valores, setValores] = useState<Record<string, ValorSerie>>({});
  const valoresSeedados = useRef(false);
  // Série + campos editados desde a última troca de série/exercício; controla o botão
  // "Aplicar para as próximas séries".
  const [edicao, setEdicao] = useState<EdicaoAtual>(null);

  // Restaura um descanso em andamento após reload (página descartada em segundo plano).
  useEffect(() => {
    const d = carregarDescanso();
    if (d && d.fimEm > Date.now()) setDescanso(d);
    else limparDescanso();
  }, []);

  // Semeia `valores` uma única vez, quando a sessão chega do servidor (staleTime
  // Infinity — depois disso o cache só muda por escrita nossa, já refletida em `valores`).
  useEffect(() => {
    if (valoresSeedados.current || !sessao) return;
    valoresSeedados.current = true;
    const inicial: Record<string, ValorSerie> = {};
    for (const exSessao of sessao.exercicios) {
      for (const serie of exSessao.series) {
        inicial[serie.id] = { reps: serie.reps?.toString() ?? "", peso: serie.peso?.toString() ?? "", rpe: serie.rpe?.toString() ?? "" };
      }
    }
    setValores(inicial);
  }, [sessao]);

  // Troca de exercício invalida a edição rastreada (índice é relativo ao exercício atual).
  useEffect(() => { setEdicao(null); }, [idx]);
```

- [ ] **Step 4: `mudarCampo` — substitui o `setReps`/`setPeso`/`setRpe` que antes viviam no `SerieRow`**

Logo abaixo da função `enfileirarSerieComCache`, acrescentar:

```tsx
  function mudarCampo(i: number, serieId: string, campo: "reps" | "peso" | "rpe", valor: string) {
    setValores((v) => ({ ...v, [serieId]: { ...(v[serieId] ?? { reps: "", peso: "", rpe: "" }), [campo]: valor } }));
    if (campo === "reps" || campo === "peso") setEdicao((e) => marcarEdicao(e, i, campo));
  }
```

- [ ] **Step 5: Seedar `valores` e limpar `edicao` ao adicionar/remover série**

Em `adicionarSerieNova`, trocar:

```tsx
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? adicionarSerieNaSessao(old, reId, nova) : old));
    adicionarSerieLocal(id, reId, nova);
    fila.enfileirarNovaSerie({ serieId, rotinaExercicioId: reId, exercicioId: ex.exercicioId, exercicioNome: ex.exercicio.nome, repsAlvo: nova.repsAlvo, peso: nova.peso });
```

por:

```tsx
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? adicionarSerieNaSessao(old, reId, nova) : old));
    adicionarSerieLocal(id, reId, nova);
    setValores((v) => ({ ...v, [serieId]: { reps: "", peso: nova.peso?.toString() ?? "", rpe: "" } }));
    setEdicao(null);
    fila.enfileirarNovaSerie({ serieId, rotinaExercicioId: reId, exercicioId: ex.exercicioId, exercicioNome: ex.exercicio.nome, repsAlvo: nova.repsAlvo, peso: nova.peso });
```

Em `removerSerieNova`, trocar:

```tsx
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? removerSerieDaSessao(old, reId, serieId) : old));
    removerSerieLocal(id, reId, serieId);
    fila.enfileirarRemocao(serieId);
```

por:

```tsx
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? removerSerieDaSessao(old, reId, serieId) : old));
    removerSerieLocal(id, reId, serieId);
    setEdicao(null);
    fila.enfileirarRemocao(serieId);
```

- [ ] **Step 6: `aplicarProximasNaSessao` — precisa vir depois de `const ex = ...` (usa `ex.series`)**

Logo após a função `descansarApos` (antes de `moverExercicioAtual`), acrescentar:

```tsx
  // Aplica os campos que o usuário editou na série `edicao.i` às séries de baixo do
  // MESMO exercício, atualiza a tela e enfileira o salvamento de cada uma afetada.
  function aplicarProximasNaSessao(): void {
    if (!ex || !edicao) return;
    const arr: SerieEdit[] = ex.series.map((s) => {
      const v = valores[s.id] ?? { reps: "", peso: "", rpe: "" };
      return { id: s.id, reps: v.reps, peso: v.peso };
    });
    const { series: novo, patches } = aplicarEdicaoAbaixo(arr, edicao);
    setValores((v) => {
      const copia = { ...v };
      for (const s of novo) copia[s.id] = { ...(copia[s.id] ?? { reps: "", peso: "", rpe: "" }), reps: s.reps, peso: s.peso };
      return copia;
    });
    for (const { id: serieId, patch } of patches) enfileirarSerieComCache(serieId, patch);
    setEdicao(null);
  }
```

- [ ] **Step 7: Passar `valor`/`onCampoChange` pro `SerieRow` e mostrar o botão**

Trocar:

```tsx
                {ex.series.map((s) => <SerieRow key={s.id} s={s} feita={feitas[s.id] ?? s.concluida} enfileirar={enfileirarSerieComCache} onToggleFeita={(sid, f) => setFeitas((m) => ({ ...m, [sid]: f }))} onConcluir={(serieId) => descansarApos({ ...feitas, [serieId]: true })} podeRemover={ex.series.length > 1} onRemover={() => removerSerieNova(s.id)} />)}
              </tbody>
            </table>

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-neutral-900 px-4 py-3">
```

por:

```tsx
                {ex.series.map((s, i) => <SerieRow key={s.id} s={s} valor={valores[s.id] ?? { reps: "", peso: "", rpe: "" }} feita={feitas[s.id] ?? s.concluida} onCampoChange={(campo, valor) => mudarCampo(i, s.id, campo, valor)} enfileirar={enfileirarSerieComCache} onToggleFeita={(sid, f) => setFeitas((m) => ({ ...m, [sid]: f }))} onConcluir={(serieId) => descansarApos({ ...feitas, [serieId]: true })} podeRemover={ex.series.length > 1} onRemover={() => removerSerieNova(s.id)} />)}
              </tbody>
            </table>

            {podeAplicarAbaixo(edicao, ex.series.length) && (
              <button type="button" onClick={aplicarProximasNaSessao}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-acento/40 bg-acento/10 py-2 text-sm font-semibold text-acento hover:bg-acento/20">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
                Aplicar para as próximas séries
              </button>
            )}

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-neutral-900 px-4 py-3">
```

- [ ] **Step 8: Typecheck**

Run: `pnpm --filter @hercules/web typecheck`
Expected: sem erros.

- [ ] **Step 9: Build**

Run: `pnpm --filter @hercules/web build`
Expected: build completa sem erros.

- [ ] **Step 10: Teste manual (dev server)**

Run: `pnpm dev:web` (e `pnpm dev:api` numa outra aba, se a API local não estiver rodando)

Roteiro no navegador:
1. Iniciar um treino de uma ficha com um exercício de 3+ séries.
2. Editar o peso da 1ª série → o botão "Aplicar para as próximas séries" aparece abaixo da tabela.
3. Tocar no botão → 2ª e 3ª séries mudam pro mesmo peso; botão some.
4. Marcar a 2ª série como concluída (✓); editar o peso da 1ª de novo e aplicar → confirmar que a 2ª (já concluída) também é sobrescrita, mas continua marcada ✓ (o check não é desfeito).
5. Editar reps da 2ª série sem aplicar, trocar de exercício (↓) e voltar (↑) → botão não reaparece sozinho.
6. Editar peso da última série do exercício → botão não aparece (nada abaixo).
7. Adicionar uma série nova enquanto o botão estiver visível → botão some.
8. Recarregar a página no meio do treino → valores editados continuam corretos (nada regride no reload).

Ctrl+C nos dois processos ao terminar.

- [ ] **Step 11: Commit**

```bash
git add apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(sessao): aplicar reps/peso editados às próximas séries do treino em andamento"
```

---

## Fora de escopo (não fazer aqui)

- Deploy pra VM — fica pra quando o Angelo pedir (roteiro em [[RUNBOOK_DEPLOY]] do Hércules, sempre via `scripts/deploy.ps1`).
- Qualquer mudança em RPE participar do "aplicar pra baixo" — fora do pedido original (só reps/peso).
- Atualizar o README do produto Hércules — o `HANDOFF.md`/README já falam em "polir Explorar/Mais"; se quiser registrar essa entrega lá, é uma decisão separada no fim da sessão.
