# Avanço automático + reordenar exercícios — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao terminar todas as séries de um exercício, o descanso anuncia o próximo e a tela avança ao zerar; e reordenar exercícios por setas ↑↓ na ficha e na execução (refletindo na ficha), com suporte offline.

**Architecture:** Parte 1 é só front (`SessaoPage` + tipo do descanso). Parte 2 adiciona 2 endpoints de ordem (ficha e sessão), funções puras de reordenação no shared/front, um item `ordem` na fila offline e setas ↑↓ nas duas telas.

**Tech Stack:** Fastify + `pg` (transações), React + React Query, TypeScript, fila em localStorage.

Spec: `docs/superpowers/specs/2026-06-18-avanco-auto-e-reordenar-design.md`

**Ambiente:** `pnpm` fora do PATH → `corepack pnpm` / `npx`. Testes puros: `cd packages/shared && npx tsx --test src/<arq>.test.ts` (e os do front rodam via `npx tsx --test` no arquivo). Typecheck: `npx tsc --noEmit` por pacote. Smokes: `cd apps/api && npx tsx scripts/smoke-<nome>.ts`. Migration: `corepack pnpm --filter @hercules/api migrate:up`. Banco `hercules_dev` de pé, usuário `angelo`/`142536`. Branch `master` (consentido).

---

## Task 1: Parte 1 — Avanço automático + notificação com o próximo exercício

**Files:**
- Modify: `apps/web/src/routes/SessaoPage.tsx`

Não há infra de teste de componente no projeto (testa-se lógica pura + smokes); esta task valida por typecheck + manual.

- [ ] **Step 1: Tipo do descanso carrega destino e corpo**

Modify `apps/web/src/routes/SessaoPage.tsx` — trocar o tipo `Descanso` e os helpers de persistência (linhas ~35-50):

```tsx
type Descanso = { id: string; fimEm: number; avancarPara?: number | null; corpo?: string };
const CHAVE_DESCANSO = "hercules.descanso";
function salvarDescanso(d: Descanso): void {
  try { localStorage.setItem(CHAVE_DESCANSO, JSON.stringify(d)); } catch { /* quota/privado: ignora */ }
}
function carregarDescanso(): Descanso | null {
  try {
    const raw = localStorage.getItem(CHAVE_DESCANSO);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Descanso>;
    return typeof d.id === "string" && typeof d.fimEm === "number"
      ? { id: d.id, fimEm: d.fimEm, avancarPara: d.avancarPara ?? null, corpo: d.corpo }
      : null;
  } catch { return null; }
}
function limparDescanso(): void {
  try { localStorage.removeItem(CHAVE_DESCANSO); } catch { /* ignora */ }
}
```

- [ ] **Step 2: `iniciarDescanso` recebe corpo + destino; `fimDescanso` avança; `ajustarDescanso` preserva o corpo**

Modify `SessaoPage.tsx` — substituir as funções `iniciarDescanso`, `fimDescanso` e `ajustarDescanso` (linhas ~153-178) por:

```tsx
  function iniciarDescanso(seg: number, corpo: string, avancarPara: number | null = null) {
    if (!seg || seg <= 0) { if (avancarPara != null) setIdx(avancarPara); return; }
    destravarAudio();
    const d = novoId();
    const novo: Descanso = { id: d, fimEm: Date.now() + seg * 1000, avancarPara, corpo };
    setDescanso(novo);
    salvarDescanso(novo);
    void agendarDescanso(d, seg, "Descanso acabou", corpo).catch(() => {});
  }
  function fimDescanso() {
    if (descanso) {
      void cancelarDescanso(descanso.id).catch(() => {});
      if (descanso.avancarPara != null) setIdx(descanso.avancarPara);
    }
    setDescanso(null);
    limparDescanso();
  }
  // ±15s: move o instante de fim e re-agenda o push pro novo restante, preservando
  // o corpo (próxima série / próximo exercício) e o destino de avanço.
  function ajustarDescanso(delta: number) {
    setDescanso((d) => {
      if (!d) return d;
      const fimEm = Math.max(Date.now() + 5000, d.fimEm + delta * 1000);
      const restante = Math.max(1, Math.round((fimEm - Date.now()) / 1000));
      void agendarDescanso(d.id, restante, "Descanso acabou", d.corpo ?? "Próxima série").catch(() => {});
      const novo: Descanso = { ...d, fimEm };
      salvarDescanso(novo);
      return novo;
    });
  }
```

- [ ] **Step 3: Helper que decide corpo + avanço; usar nos dois pontos que descansam**

Modify `SessaoPage.tsx` — adicionar a helper logo após `mudarDescanso` (perto da linha ~193, dentro do componente, onde `ex`/`idx`/`total`/`sessao` estão no escopo):

```tsx
  // Decide a notificação e se avança: se todas as séries do exercício ficaram feitas,
  // é o "descanso de transição" — anuncia o próximo exercício (ou "concluir" no último).
  function descansarApos(feitasAgora: Record<string, boolean>): void {
    if (!ex) return;
    const todasFeitas = ex.series.every((s) => feitasAgora[s.id] ?? s.concluida);
    const temProximo = idx < total - 1;
    const avancarPara = todasFeitas && temProximo ? idx + 1 : null;
    const corpo = todasFeitas
      ? (temProximo ? `Próximo: ${sessao.exercicios[idx + 1]!.exercicio.nome}` : "Última série! Bora concluir")
      : `Próxima série — ${ex.exercicio.nome}`;
    iniciarDescanso(descansoAtual, corpo, avancarPara);
  }
```

- [ ] **Step 4: `SerieRow` informa qual série concluiu; pai usa `descansarApos`**

Modify `SessaoPage.tsx`:

(a) Em `SerieRow`, mudar a prop `onConcluir` pra receber o id e passá-lo. Na assinatura do componente (linha ~52) trocar `onConcluir: () => void` por `onConcluir: (serieId: string) => void`; e no botão de concluir (linha ~70) trocar `if (nv) onConcluir();` por `if (nv) onConcluir(s.id);`.

(b) No uso do `SerieRow` (linha ~225), trocar `onConcluir={() => iniciarDescanso(descansoAtual, ex.exercicio.nome)}` por:

```tsx
onConcluir={(serieId) => descansarApos({ ...feitas, [serieId]: true })}
```

(c) No botão "Iniciar" (linhas ~236-241), trocar o handler por:

```tsx
              onClick={() => {
                const proxima = ex.series.find((s) => !(feitas[s.id] ?? s.concluida));
                let feitasAgora = feitas;
                if (proxima) {
                  setFeitas((m) => ({ ...m, [proxima.id]: true }));
                  enfileirarSerieComCache(proxima.id, { concluida: true });
                  feitasAgora = { ...feitas, [proxima.id]: true };
                }
                descansarApos(feitasAgora);
              }}
```

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(web): descanso de transição — avança ao próximo exercício e anuncia na notificação"
```

---

## Task 2: Backend — reordenar ficha (`db/rotinas.ts` + rota)

**Files:**
- Modify: `apps/api/src/db/rotinas.ts`
- Modify: `apps/api/src/routes/rotinas.ts`

- [ ] **Step 1: `reordenar` no db**

Modify `apps/api/src/db/rotinas.ts` — adicionar (perto de `removerExercicio`):

```ts
// Reescreve posicao dos vínculos da rotina segundo `ordem` (lista de ids). Em
// transação; só se a rotina for do usuário e `ordem` contiver exatamente os vínculos.
export async function reordenar(usuarioId: string, rotinaId: string, ordem: string[]): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `SELECT re.id FROM rotina_exercicios re
         JOIN rotinas r ON r.id = re.rotina_id
        WHERE re.rotina_id = $1 AND r.usuario_id = $2 AND r.deleted_at IS NULL`,
      [rotinaId, usuarioId],
    );
    const atuais = rows.map((r) => r.id);
    if (atuais.length !== ordem.length || !atuais.every((id) => ordem.includes(id))) {
      await client.query("ROLLBACK");
      return false;
    }
    for (let i = 0; i < ordem.length; i++) {
      await client.query(`UPDATE rotina_exercicios SET posicao = $2 WHERE id = $1`, [ordem[i], i]);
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

- [ ] **Step 2: Rota**

Modify `apps/api/src/routes/rotinas.ts` — adicionar antes do `}` final de `rotinasRoutes`:

```ts
  app.patch("/api/v1/rotinas/:id/ordem", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ordem = (req.body as { ordem?: unknown }).ordem;
    if (!Array.isArray(ordem) || ordem.some((x) => typeof x !== "string")) {
      return reply.code(400).send({ error: "ordem deve ser uma lista de ids" });
    }
    const ok = await rotinasDb.reordenar(req.usuario!.id, id, ordem as string[]);
    if (!ok) return reply.code(404).send({ error: "rotina não encontrada ou ordem inválida" });
    return reply.code(204).send();
  });
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/db/rotinas.ts apps/api/src/routes/rotinas.ts
git commit -m "feat(api): PATCH /rotinas/:id/ordem — reordena exercícios da ficha"
```

---

## Task 3: Backend — reordenar execução (`db/sessoes.ts` + rota)

**Files:**
- Modify: `apps/api/src/db/sessoes.ts`
- Modify: `apps/api/src/routes/sessoes.ts`

- [ ] **Step 1: `reordenarSessao` no db (com sync da ficha)**

Modify `apps/api/src/db/sessoes.ts` — adicionar (perto de `removerSerie`):

```ts
// Reordena os exercícios da sessão em andamento: reescreve posicao_ex das séries de
// cada rotina_exercicio_id segundo `ordem`, e sincroniza a posicao da ficha (decisão:
// reordenar no treino reflete na ficha). Em transação, ownership-guarded.
export async function reordenarSessao(
  usuarioId: string,
  sessaoId: string,
  ordem: string[],
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }
    for (let i = 0; i < ordem.length; i++) {
      const reId = ordem[i]!;
      await client.query(
        `UPDATE series_registradas SET posicao_ex = $3 WHERE sessao_id = $1 AND rotina_exercicio_id = $2`,
        [sessaoId, reId, i],
      );
      await client.query(
        `UPDATE rotina_exercicios re SET posicao = $2
           WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $3)`,
        [reId, i, usuarioId],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return buscar(usuarioId, sessaoId);
}
```

(`buscar` é a função que devolve a `SessaoExecucao`, já usada por `adicionarSerie`/`removerSerie`.)

- [ ] **Step 2: Rota**

Modify `apps/api/src/routes/sessoes.ts` — adicionar após a rota de remover série (após a linha ~74):

```ts
  // PATCH /api/v1/sessoes/:id/ordem — reordena exercícios da execução (reflete na ficha)
  app.patch("/api/v1/sessoes/:id/ordem", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ordem = (req.body as { ordem?: unknown }).ordem;
    if (!Array.isArray(ordem) || ordem.some((x) => typeof x !== "string")) {
      return reply.code(400).send({ error: "ordem deve ser uma lista de ids" });
    }
    const s = await sessoesDb.reordenarSessao(req.usuario!.id, id, ordem as string[]);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/api && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/db/sessoes.ts apps/api/src/routes/sessoes.ts
git commit -m "feat(api): PATCH /sessoes/:id/ordem — reordena execução + sincroniza ficha"
```

---

## Task 4: Backend — smoke da reordenação

**Files:**
- Modify: `apps/api/scripts/smoke-rotinas.ts`
- Modify: `apps/api/scripts/smoke-sessao.ts`

- [ ] **Step 1: Estender o smoke (reusa app/cookie/check; usa o bloco de séries que já existe lá)**

Modify `apps/api/scripts/smoke-rotinas.ts` — antes do bloco final de resumo/`process.exit`, acrescentar (cria uma rotina com 2 exercícios, reordena, lê de volta):

```ts
// --- Fatia: reordenar exercícios da ficha ---
{
  const cat = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as Array<{ id: string }>;
  const ex1 = cat[0]!.id, ex2 = cat[1]!.id;
  const rotId = randomUUID();
  await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rotId, nome: "Smoke Ordem" } });
  const v1 = randomUUID(), v2 = randomUUID();
  await app.inject({ method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie }, payload: { id: v1, exercicioId: ex1, posicao: 0 } });
  await app.inject({ method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie }, payload: { id: v2, exercicioId: ex2, posicao: 1 } });

  const r1 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ id: string }> };
  check("ordem inicial: v1, v2", r1.exercicios[0]!.id === v1 && r1.exercicios[1]!.id === v2, r1.exercicios.map((e) => e.id));

  const reord = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rotId}/ordem`, headers: { cookie }, payload: { ordem: [v2, v1] } });
  check("reordenar => 204", reord.statusCode === 204, reord.statusCode);
  const r2 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ id: string }> };
  check("ordem após reordenar: v2, v1", r2.exercicios[0]!.id === v2 && r2.exercicios[1]!.id === v1, r2.exercicios.map((e) => e.id));

  const ruim = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rotId}/ordem`, headers: { cookie }, payload: { ordem: [v1] } });
  check("ordem incompleta => 404", ruim.statusCode === 404, ruim.statusCode);

  await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } });
}
```

> Se `randomUUID` ainda não estiver importado no topo do arquivo, adicionar `import { randomUUID } from "node:crypto";` como primeira linha.

- [ ] **Step 2: Smoke da reordenação na execução (`smoke-sessao.ts`)**

Modify `apps/api/scripts/smoke-sessao.ts` — o smoke já cria a rotina `rid` com 1 exercício (`reid`) e a sessão `sid`. Adicionar um 2º exercício à rotina e à sessão exigiria refazer o setup; em vez disso, cobrir o endpoint de forma direta antes da conclusão. Após o bloco "Parte B2" (reordenar com 1 exercício é no-op, mas valida contrato), inserir:

```ts
// Parte B3: endpoint de ordem da sessão responde e sincroniza (com 1 exercício é no-op, valida o contrato).
const ord = await app.inject({ method: "PATCH", url: `/api/v1/sessoes/${sid}/ordem`, headers: { cookie }, payload: { ordem: [reid] } });
check("reordenar sessão => 200", ord.statusCode === 200, ord.statusCode);
const ordBody = ord.json() as { exercicios: Array<{ rotinaExercicioId: string | null }> };
check("sessão volta com o exercício", ordBody.exercicios[0]?.rotinaExercicioId === reid, ordBody.exercicios[0]?.rotinaExercicioId);
const ordRuim = await app.inject({ method: "PATCH", url: `/api/v1/sessoes/__inexistente__/ordem`, headers: { cookie }, payload: { ordem: [reid] } });
check("reordenar sessão inexistente => 404", ordRuim.statusCode === 404, ordRuim.statusCode);
```

> A reordenação com troca real de posição (2+ exercícios reescrevendo `posicao_ex` e sincronizando a ficha) é coberta de ponta a ponta na verificação manual; o smoke valida o contrato/ownership do endpoint.

- [ ] **Step 3: Rodar os smokes**

Run: `cd apps/api && npx tsx scripts/smoke-rotinas.ts && npx tsx scripts/smoke-sessao.ts`
Expected: `TODOS OS CHECKS PASSARAM` nos dois.

- [ ] **Step 4: Commit**

```bash
git add apps/api/scripts/smoke-rotinas.ts apps/api/scripts/smoke-sessao.ts
git commit -m "test(api): smoke cobre reordenação de exercícios (ficha + sessão)"
```

---

## Task 5: Front — função pura de reordenação + API + fila offline

**Files:**
- Modify: `apps/web/src/features/sessao/sessao-local.ts`
- Create: `apps/web/src/features/sessao/sessao-local.test.ts` (ou estende se já existir um teste tsx)
- Modify: `apps/web/src/features/sessao/fila-salvamento.ts`
- Modify: `apps/web/src/features/sessao/useFilaSalvamento.ts`
- Modify: `apps/web/src/features/sessao/sessao.api.ts`
- Modify: `apps/web/src/features/rotinas/rotinas.api.ts`
- Modify: `apps/web/scripts/test-fila.ts` (a assinatura de `salvar` muda — ver Step 4)

- [ ] **Step 1: Função pura `reordenarExerciciosNaSessao` + reflexo local**

Modify `apps/web/src/features/sessao/sessao-local.ts` — adicionar após `removerSerieDaSessao`:

```ts
// PURA: reordena os exercícios da sessão segundo `ordem` (rotinaExercicioId), imutável.
export function reordenarExerciciosNaSessao(sessao: SessaoExecucao, ordem: string[]): SessaoExecucao {
  const pos = new Map(ordem.map((id, i) => [id, i]));
  const exercicios = [...sessao.exercicios].sort(
    (a, b) => (pos.get(a.rotinaExercicioId ?? "") ?? 0) - (pos.get(b.rotinaExercicioId ?? "") ?? 0),
  );
  return { ...sessao, exercicios };
}

// Reflete a reordenação na sessão local persistida (offline, não-sincronizada).
export function reordenarExerciciosLocal(sessaoId: string, ordem: string[]): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(reordenarExerciciosNaSessao(local.sessao, ordem), false);
  }
}
```

- [ ] **Step 2: Teste da função pura**

Create `apps/web/src/features/sessao/sessao-local.test.ts` (se já existir, acrescentar os testes):

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { reordenarExerciciosNaSessao } from "./sessao-local.ts";
import type { SessaoExecucao } from "@hercules/shared";

const base: SessaoExecucao = {
  id: "s1", rotinaId: "r1", rotinaNome: "T", status: "em_andamento", iniciadaEm: "2026-06-18T10:00:00Z",
  exercicios: [
    { rotinaExercicioId: "a", exercicioId: "ea", descansoSeg: 90, exercicio: { id: "ea", nome: "A", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
    { rotinaExercicioId: "b", exercicioId: "eb", descansoSeg: 90, exercicio: { id: "eb", nome: "B", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
    { rotinaExercicioId: "c", exercicioId: "ec", descansoSeg: 90, exercicio: { id: "ec", nome: "C", grupoMuscular: null, descricao: "", demoImagens: [], thumbUrl: null, descansoPadraoSeg: 90, origem: "catalogo", criadoEm: "" }, series: [], ultimaVez: [] },
  ],
};

test("reordenarExerciciosNaSessao: aplica a nova ordem", () => {
  const out = reordenarExerciciosNaSessao(base, ["c", "a", "b"]);
  assert.deepEqual(out.exercicios.map((e) => e.rotinaExercicioId), ["c", "a", "b"]);
});

test("reordenarExerciciosNaSessao: não muta o original", () => {
  reordenarExerciciosNaSessao(base, ["b", "a", "c"]);
  assert.deepEqual(base.exercicios.map((e) => e.rotinaExercicioId), ["a", "b", "c"]);
});
```

- [ ] **Step 3: Rodar o teste**

Run: `cd apps/web && npx tsx --test src/features/sessao/sessao-local.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 4: Fila ganha o item `ordem`**

Modify `apps/web/src/features/sessao/fila-salvamento.ts`:

(a) Em `FilaPersistida` adicionar o campo:

```ts
export interface FilaPersistida {
  criar: CriarPend | null;
  novasSeries: Record<string, NovaSerieInput>;
  remocoes: string[];
  ordem: string[] | null;
  series: Record<string, SeriePatch>;
  concluir: string | null;
}
```

(b) Atualizar `carregar` pra ler `ordem` (default null):

```ts
    return { criar: p.criar ?? null, novasSeries: p.novasSeries ?? {}, remocoes: p.remocoes ?? [], ordem: p.ordem ?? null, series: p.series ?? {}, concluir: p.concluir ?? null };
```

(e o retorno do catch idem, com `ordem: null`).

(c) `salvar` recebe `ordem`:

```ts
export function salvar(criar: CriarPend | null, novasSeries: Map<string, NovaSerieInput>, remocoes: string[], ordem: string[] | null, series: Map<string, SeriePatch>, concluir: string | null): void {
  if (typeof localStorage === "undefined") return;
  const obj: FilaPersistida = { criar, novasSeries: Object.fromEntries(novasSeries), remocoes, ordem, series: Object.fromEntries(series), concluir };
  try { localStorage.setItem(CHAVE, JSON.stringify(obj)); } catch { /* quota/privado: ignora */ }
}
```

(d) Atualizar as chamadas de `salvar` em `enfileirarCriacao`, `limparCriacao`, `enfileirarNovaSerie`, `enfileirarRemocao` pra passar `atual.ordem` na nova posição (4º argumento). E adicionar:

```ts
export function enfileirarOrdem(ordem: string[]): void {
  const atual = carregar();
  salvar(atual.criar, new Map(Object.entries(atual.novasSeries)), atual.remocoes, ordem, new Map(Object.entries(atual.series)), atual.concluir);
}
```

As 4 chamadas existentes viram, respectivamente:
- `enfileirarCriacao`: `salvar({ id, input }, new Map(Object.entries(atual.novasSeries)), atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);`
- `limparCriacao`: `salvar(null, new Map(Object.entries(atual.novasSeries)), atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);`
- `enfileirarNovaSerie`: `salvar(atual.criar, novas, atual.remocoes, atual.ordem, new Map(Object.entries(atual.series)), atual.concluir);`
- `enfileirarRemocao` (os dois `salvar`): inserir `atual.ordem` como 4º argumento em ambos.

(e) **`apps/web/scripts/test-fila.ts` (~linha 79)** chama `salvar` direto com a assinatura antiga (5 args) — inserir `null` na 4ª posição (ordem):

```ts
  salvar(null, new Map(), [], null, new Map([["s1", { peso: 50 }]]), null); // (criar, novasSeries, remocoes, ordem, series, concluir)
```

- [ ] **Step 5: `useFilaSalvamento` executa o passo `ordem`**

Modify `apps/web/src/features/sessao/useFilaSalvamento.ts`:

(a) `Deps` ganha `reordenarSessao`:

```ts
  reordenarSessao: (ordem: string[]) => Promise<SessaoExecucao>;
```

(b) `Fila` ganha `enfileirarOrdem`:

```ts
  enfileirarOrdem: (ordem: string[]) => void;
```

(c) Adicionar a ref e incluir no `persistir`/`recomputarStatus`/restauração:

```ts
  const ordemPend = useRef<string[] | null>(null);
```
- `persistir`: `salvar(criarPend.current, novasSeriesPend.current, remocoesPend.current, ordemPend.current, pendentes.current, concluirPend.current)`.
- `recomputarStatus`: incluir `ordemPend.current !== null` no `temPendencia`.
- No `useEffect` de restauração: `ordemPend.current = p.ordem;`.

(d) No `flush`, após o bloco `(0.6)` de remoções e antes do `try` dos patches, adicionar:

```ts
    // (0.7) Reordenação (depois que os blocos existem; antes dos PATCHes/concluir).
    if (ordemPend.current) {
      try {
        await depsRef.current.reordenarSessao(ordemPend.current);
        ordemPend.current = null;
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        ordemPend.current = null;
        persistir();
        depsRef.current.onErroFatal(`Não foi possível reordenar (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false; recomputarStatus(); return;
      }
    }
```

(e) Adicionar o `enfileirarOrdem` e incluí-lo no objeto retornado:

```ts
  const enfileirarOrdem = useCallback((ordem: string[]) => {
    ordemPend.current = ordem;
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);
```
E no `return { ... }` final, acrescentar `enfileirarOrdem`.

- [ ] **Step 6: Camadas de API**

Modify `apps/web/src/features/sessao/sessao.api.ts` — adicionar:

```ts
export const reordenarSessao = (id: string, ordem: string[]): Promise<SessaoExecucao> =>
  apiFetch<SessaoExecucao>(`/api/v1/sessoes/${encodeURIComponent(id)}/ordem`, { method: "PATCH", body: { ordem } });
```
(garantir que `SessaoExecucao` está importado de `@hercules/shared` nesse arquivo).

Modify `apps/web/src/features/rotinas/rotinas.api.ts` — adicionar:

```ts
export const reordenarRotina = (rotinaId: string, ordem: string[]): Promise<void> =>
  apiFetch(`/api/v1/rotinas/${encodeURIComponent(rotinaId)}/ordem`, { method: "PATCH", body: { ordem } });
```

- [ ] **Step 7: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/sessao/sessao-local.ts apps/web/src/features/sessao/sessao-local.test.ts apps/web/src/features/sessao/fila-salvamento.ts apps/web/src/features/sessao/useFilaSalvamento.ts apps/web/src/features/sessao/sessao.api.ts apps/web/src/features/rotinas/rotinas.api.ts
git commit -m "feat(web): reordenação na sessão (função pura + fila offline + APIs)"
```

---

## Task 6: Front — setas ↑↓ na ficha (`RotinaEditorPage`)

**Files:**
- Modify: `apps/web/src/routes/RotinaEditorPage.tsx`

- [ ] **Step 1: Importar `reordenarRotina` e passar handlers de mover pra `LinhaExercicio`**

Modify `apps/web/src/routes/RotinaEditorPage.tsx`:

(a) No import de `../features/rotinas/rotinas.api.ts`, acrescentar `reordenarRotina`.

(b) `LinhaExercicio` ganha props de mover. Trocar a assinatura por:

```tsx
function LinhaExercicio({ ve, aoMudar, onMover, podeSubir, podeDescer }: { ve: RotinaExercicio; aoMudar: () => void; onMover: (dir: -1 | 1) => void; podeSubir: boolean; podeDescer: boolean }) {
```

(c) No cabeçalho da linha (dentro do `<div className="flex items-center gap-3 py-3">`, depois do `<Link>` de evolução), adicionar os botões de mover:

```tsx
        <div className="flex shrink-0 flex-col">
          <button type="button" onClick={() => onMover(-1)} disabled={!podeSubir} aria-label="subir" className="px-2 text-neutral-400 disabled:opacity-20">▲</button>
          <button type="button" onClick={() => onMover(1)} disabled={!podeDescer} aria-label="descer" className="px-2 text-neutral-400 disabled:opacity-20">▼</button>
        </div>
```

- [ ] **Step 2: Implementar o mover na `RotinaEditorPage`**

Modify `RotinaEditorPage.tsx` — onde a lista é renderizada (o `.map` em `rotina.exercicios`, linha ~163), adicionar a função de mover e passar as props. Antes do `return` (ou perto de `invalidar`), adicionar:

```tsx
  function moverExercicio(i: number, dir: -1 | 1): void {
    if (!rotina) return;
    const j = i + dir;
    if (j < 0 || j >= rotina.exercicios.length) return;
    const nova = [...rotina.exercicios];
    [nova[i], nova[j]] = [nova[j]!, nova[i]!];
    const ordem = nova.map((e) => e.id);
    qc.setQueryData<RotinaDetalhe>(["rotina", id], (old) => (old ? { ...old, exercicios: nova } : old));
    void reordenarRotina(id, ordem).then(invalidar).catch(invalidar);
  }
```

E no `.map`, trocar por:

```tsx
            {rotina.exercicios.map((ve, i) => (
              <LinhaExercicio
                key={ve.id}
                ve={ve}
                aoMudar={invalidar}
                onMover={(dir) => moverExercicio(i, dir)}
                podeSubir={i > 0}
                podeDescer={i < rotina.exercicios.length - 1}
              />
            ))}
```

(`RotinaDetalhe` precisa estar importado de `@hercules/shared` no arquivo — adicionar ao import de tipos se não estiver.)

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/routes/RotinaEditorPage.tsx
git commit -m "feat(web): setas para reordenar exercícios na ficha"
```

---

## Task 7: Front — setas ↑↓ na execução (`SessaoPage`)

**Files:**
- Modify: `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Importar a função pura de reorder e ligar a fila**

Modify `apps/web/src/routes/SessaoPage.tsx`:

(a) No import de `../features/sessao/sessao-local.ts`, acrescentar `reordenarExerciciosNaSessao, reordenarExerciciosLocal`.

(b) No import de `../features/sessao/sessao.api.ts`, acrescentar `reordenarSessao`.

(c) Na config do `useFilaSalvamento` (o objeto passado a `useFilaSalvamento({...})`), acrescentar:

```tsx
    reordenarSessao: (ordem: string[]) => reordenarSessao(id, ordem),
```

- [ ] **Step 2: Função de mover o exercício atual + botões**

Modify `SessaoPage.tsx`:

(a) Adicionar a função (perto de `mudarDescanso`, com `sessao`/`idx`/`total` no escopo):

```tsx
  function moverExercicioAtual(dir: -1 | 1): void {
    const j = idx + dir;
    if (j < 0 || j >= total) return;
    const nova = [...sessao.exercicios];
    [nova[idx], nova[j]] = [nova[j]!, nova[idx]!];
    const ordem = nova.map((e) => e.rotinaExercicioId).filter((x): x is string => x != null);
    if (ordem.length !== nova.length) return; // não reordena se houver bloco sem vínculo
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? reordenarExerciciosNaSessao(old, ordem) : old));
    reordenarExerciciosLocal(id, ordem);
    fila.enfileirarOrdem(ordem);
    setIdx(j); // segue o exercício movido
  }
```

(b) Abaixo do nome do exercício (depois do bloco `<h1>`/última vez, linha ~215), adicionar a barra de mover:

```tsx
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => moverExercicioAtual(-1)} disabled={idx === 0} className="rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-300 disabled:opacity-30">▲ Mover acima</button>
              <button type="button" onClick={() => moverExercicioAtual(1)} disabled={idx >= total - 1} className="rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-300 disabled:opacity-30">▼ Mover abaixo</button>
            </div>
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/routes/SessaoPage.tsx
git commit -m "feat(web): setas para reordenar exercícios durante a execução (offline via fila)"
```

---

## Task 8: Verificação final — build + smokes

**Files:** nenhum (verificação)

- [ ] **Step 1: Testes puros do front (reorder)**

Run: `cd apps/web && npx tsx --test src/features/sessao/sessao-local.test.ts`
Expected: PASS.

- [ ] **Step 2: Smokes da API**

Run: `cd apps/api && npx tsx scripts/smoke-rotinas.ts && npx tsx scripts/smoke-sessao.ts`
Expected: `TODOS OS CHECKS PASSARAM` nos dois.

- [ ] **Step 3: Typecheck do monorepo + build do web**

Run (da raiz): `corepack pnpm -r typecheck`
Run: `cd apps/web && corepack pnpm build`
Expected: tudo Done, build sem erro.

---

## Verificação final (manual, device)

1. Terminar todas as séries de um exercício → o descanso anuncia "Próximo: {exercício}" e, ao zerar, a tela avança sozinha. No último exercício: "Última série! Bora concluir", sem avançar.
2. Ficha: setas ↑↓ reordenam e salvam (reabrir confirma a ordem).
3. Execução: "Mover acima/abaixo" reposiciona o exercício e, ao voltar à ficha, a ordem mudou (reflete na ficha).
4. Reordenar offline (modo avião) e ver sincronizar ao voltar a rede.
