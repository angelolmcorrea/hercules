# Adicionar série na execução (offline + atualiza a ficha) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Botão "Adicionar série" na tela de execução do treino que insere uma série na sessão atual, persiste offline (sincroniza ao reconectar) e **incrementa o `series_alvo` da ficha** para que as próximas execuções já comecem com a série extra.

**Architecture:** Endpoint idempotente `POST /api/v1/sessoes/:sessaoId/series` que insere a série (derivando `posicao_ex`/`num_serie` das séries irmãs) e, **só na inserção real**, faz `series_alvo = COALESCE(series_alvo,3)+1` na `rotina_exercicios` (espelha o `sincronizarPesoAlvo`). No cliente, a série é montada localmente (cache + sessão local) e a criação é enfileirada num novo pendente `novasSeries`, enviado na ordem **criar → novasSeries → PATCHes → concluir** (a série tem que existir no servidor antes de qualquer PATCH dela).

**Tech Stack:** Fastify+pg, React+Vite, @hercules/shared (TS direto), fila em localStorage. Testes: função pura via `node:test`/`tsx`; integração via smoke (`app.inject`). IDs: ulid (`novoId`) no cliente.

---

## Task 1 — Shared: tipo `NovaSerieInput`

**File:** `packages/shared/src/sessao-montagem.ts` (modify)

- [ ] Adicionar ao fim do arquivo:
```ts
// Série adicionada durante a execução (botão "Adicionar série").
// posicao_ex e num_serie são derivados no backend a partir das séries irmãs.
export interface NovaSerieInput {
  serieId: string;
  rotinaExercicioId: string;
  exercicioId: string;
  exercicioNome: string;
  repsAlvo: string;
  peso: number | null;
}
```
- [ ] `cd packages/shared && npm run typecheck` → limpo.
- [ ] Commit: `feat(shared): NovaSerieInput (adicionar série na execução)`.

---

## Task 2 — Backend: `adicionarSerie` + rota + smoke

**Files:** `apps/api/src/db/sessoes.ts`, `apps/api/src/routes/sessoes.ts`, `apps/api/scripts/smoke-offline.ts` (modify)

- [ ] **db/sessoes.ts** — importar o tipo (juntar ao import existente de `@hercules/shared`): `NovaSerieInput`. Adicionar função (espelha a estrutura transacional de `sincronizar`; usa `buscar` no fim):
```ts
// Adiciona uma série à sessão em andamento. Idempotente (série já existe → no-op).
// Deriva posicao_ex/num_serie das séries irmãs. Só na inserção real incrementa o
// series_alvo da ficha (pras próximas execuções já virem com a série extra).
export async function adicionarSerie(
  usuarioId: string,
  sessaoId: string,
  input: NovaSerieInput,
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }

    const existe = await client.query(
      `SELECT 1 FROM series_registradas WHERE id = $1 AND sessao_id = $2`,
      [input.serieId, sessaoId],
    );
    if (existe.rowCount === 0) {
      // posicao_ex (das irmãs) e próximo num_serie
      const meta = await client.query<{ pos: number | null; maxn: number }>(
        `SELECT MIN(posicao_ex) AS pos, COALESCE(MAX(num_serie), 0) AS maxn
           FROM series_registradas WHERE sessao_id = $1 AND rotina_exercicio_id = $2`,
        [sessaoId, input.rotinaExercicioId],
      );
      let posicaoEx = meta.rows[0]?.pos ?? null;
      if (posicaoEx === null) {
        const re = await client.query<{ posicao: number }>(
          `SELECT posicao FROM rotina_exercicios WHERE id = $1`,
          [input.rotinaExercicioId],
        );
        posicaoEx = re.rows[0]?.posicao ?? 0;
      }
      const numSerie = (meta.rows[0]?.maxn ?? 0) + 1;
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [input.serieId, sessaoId, input.rotinaExercicioId, input.exercicioId, input.exercicioNome, posicaoEx, numSerie, input.repsAlvo, input.peso],
      );
      await client.query(
        `UPDATE rotina_exercicios re SET series_alvo = COALESCE(re.series_alvo, 3) + 1
          WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)`,
        [input.rotinaExercicioId, usuarioId],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally { client.release(); }
  return buscar(usuarioId, sessaoId);
}
```
- [ ] **routes/sessoes.ts** — importar `NovaSerieInput` (juntar ao import de tipos) e registrar após o `PATCH /series/:id`:
```ts
  // POST /api/v1/sessoes/:sessaoId/series — adiciona série à execução (idempotente; bump da ficha)
  app.post("/api/v1/sessoes/:sessaoId/series", async (req, reply) => {
    const { sessaoId } = req.params as { sessaoId: string };
    const body = req.body as Partial<NovaSerieInput>;
    if (!body?.serieId || !body.rotinaExercicioId || !body.exercicioId) {
      return reply.code(400).send({ error: "serieId, rotinaExercicioId e exercicioId são obrigatórios" });
    }
    const s = await sessoesDb.adicionarSerie(req.usuario!.id, sessaoId, body as NovaSerieInput);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });
```
- [ ] **smoke-offline.ts** — antes do summary, adicionar (reusa `cookie`, `rid`, `reid`, `exId` já criados; cria uma sessão em andamento via `POST /sessoes` com novo id):
```ts
// === POST /sessoes/:id/series (adicionar série) ===
const sAtivaId = randomUUID();
await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: sAtivaId, rotinaId: rid } });
const antes = (await app.inject({ method: "GET", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } })).json() as { exercicios: { series: unknown[] }[] };
const nSeriesAntes = antes.exercicios[0]!.series.length;
const reAlvoAntes = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: { id: string; seriesAlvo: number | null }[] };
const alvoAntes = reAlvoAntes.exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;

const novaId = randomUUID();
const add = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sAtivaId}/series`, headers: { cookie }, payload: { serieId: novaId, rotinaExercicioId: reid, exercicioId: exId, exercicioNome: "x", repsAlvo: "10", peso: 70 } });
check("adicionar série => 200", add.statusCode === 200, add.statusCode);
const dep = add.json() as { exercicios: { series: { id: string }[] }[] };
check("série foi adicionada à sessão", dep.exercicios[0]!.series.length === nSeriesAntes + 1, dep.exercicios[0]!.series.length);
check("série usa o id enviado", dep.exercicios[0]!.series.some((s) => s.id === novaId));
const reAlvoDep = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: { id: string; seriesAlvo: number | null }[] };
const alvoDep = reAlvoDep.exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("series_alvo da ficha foi incrementado", (alvoDep ?? 0) === (alvoAntes ?? 3) + 1, `${alvoAntes} -> ${alvoDep}`);

// idempotência: 2º POST mesmo serieId não duplica nem re-incrementa
const add2 = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sAtivaId}/series`, headers: { cookie }, payload: { serieId: novaId, rotinaExercicioId: reid, exercicioId: exId, exercicioNome: "x", repsAlvo: "10", peso: 70 } });
const dep2 = add2.json() as { exercicios: { series: unknown[] }[] };
check("2º add não duplica série", dep2.exercicios[0]!.series.length === nSeriesAntes + 1, dep2.exercicios[0]!.series.length);
const alvo2 = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("2º add não re-incrementa series_alvo", (alvo2 ?? 0) === (alvoDep ?? 0), `${alvoDep} -> ${alvo2}`);

await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } });
```
> Confirme o shape do `GET /rotinas/:id` (campo `seriesAlvo` em cada exercício) lendo `rotinas.api`/o tipo `RotinaExercicio` — ajuste o acesso se o nome diferir. **Importante:** o smoke bumpa o `series_alvo` da ficha de teste; ele já apaga a sessão no fim, mas o bump na ficha persiste — como a ficha de teste é criada e apagada no mesmo smoke (DELETE rotina no fim), tudo bem.
- [ ] `cd apps/api && npm run smoke:offline && npm run smoke:sessao && npm run typecheck` → tudo verde.
- [ ] Commit: `feat(api): POST /sessoes/:id/series — adicionar série idempotente + bump da ficha`.

---

## Task 3 — Cliente: `adicionarSerie` na API

**File:** `apps/web/src/features/sessao/sessao.api.ts` (modify)

- [ ] Adicionar `NovaSerieInput` ao import de tipos de `@hercules/shared` e a função:
```ts
export const adicionarSerie = (sessaoId: string, input: NovaSerieInput): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(sessaoId)}/series`, { method: "POST", body: input });
```
- [ ] `cd apps/web && npm run typecheck` → limpo.
- [ ] Commit: `feat(web): adicionarSerie na API de sessão`.

---

## Task 4 — Pura: `adicionarSerieNaSessao` (+ teste)

**Files:** `apps/web/src/features/sessao/sessao-local.ts`, `apps/web/scripts/test-sessao-local.ts` (modify)

- [ ] **RED** — em `test-sessao-local.ts`, importar `adicionarSerieNaSessao` e adicionar (usa o helper `montar` já existente):
```ts
t("adicionarSerieNaSessao acrescenta a série ao exercício certo (imutável)", () => {
  const sessao = montar({ ex1: [42, 44] });
  const nova = { id: "nova1", numSerie: 3, repsAlvo: "8", reps: null, peso: 50, rpe: null, aquecimento: false, concluida: false };
  const out = adicionarSerieNaSessao(sessao, "re1", nova);
  assert.equal(out.exercicios[0]!.series.length, sessao.exercicios[0]!.series.length + 1);
  assert.equal(out.exercicios[0]!.series.at(-1)!.id, "nova1");
  assert.equal(sessao.exercicios[0]!.series.length, 2); // original não mutado
});
t("adicionarSerieNaSessao em rotinaExercicioId inexistente não altera nada", () => {
  const sessao = montar({});
  const nova = { id: "x", numSerie: 1, repsAlvo: "", reps: null, peso: null, rpe: null, aquecimento: false, concluida: false };
  assert.deepEqual(adicionarSerieNaSessao(sessao, "naoexiste", nova), sessao);
});
```
Rodar `cd apps/web && npx tsx scripts/test-sessao-local.ts` → falha (export não existe).
- [ ] **GREEN** — em `sessao-local.ts` adicionar:
```ts
// PURA: acrescenta uma série ao exercício (por rotinaExercicioId) da sessão (imutável).
export function adicionarSerieNaSessao(
  sessao: SessaoExecucao,
  rotinaExercicioId: string,
  serie: SerieRegistrada,
): SessaoExecucao {
  return {
    ...sessao,
    exercicios: sessao.exercicios.map((ex) =>
      ex.rotinaExercicioId === rotinaExercicioId ? { ...ex, series: [...ex.series, serie] } : ex,
    ),
  };
}

// Reflete a nova série na sessão local persistida (offline, não-sincronizada).
export function adicionarSerieLocal(sessaoId: string, rotinaExercicioId: string, serie: SerieRegistrada): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(adicionarSerieNaSessao(local.sessao, rotinaExercicioId, serie), false);
  }
}
```
Rodar o teste → 2 novos passam (total 7). 
- [ ] Commit: `feat(web): adicionarSerieNaSessao pura + adicionarSerieLocal`.

---

## Task 5 — Fila: pendente `novasSeries` (persistência) + teste

**Files:** `apps/web/src/features/sessao/fila-salvamento.ts`, `apps/web/scripts/test-fila.ts` (modify)

- [ ] **RED** — em `test-fila.ts`, importar `enfileirarNovaSerie` e adicionar (reusa o stub de localStorage do teste de criação; se necessário, replicar o stub):
```ts
t("enfileirarNovaSerie persiste em novasSeries sem perder series/concluir", () => {
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; }, clear: () => { for (const k of Object.keys(store)) delete store[k]; }, key: () => null, length: 0,
  } as Storage;
  limpar();
  const input = { serieId: "ns1", rotinaExercicioId: "re1", exercicioId: "ex1", exercicioNome: "x", repsAlvo: "8", peso: 50 };
  enfileirarNovaSerie(input);
  assert.deepEqual(carregar().novasSeries, { ns1: input });
});
```
Rodar `cd apps/web && npx tsx scripts/test-fila.ts` → falha.
- [ ] **GREEN** — em `fila-salvamento.ts`:
  - importar `NovaSerieInput` (juntar ao import de `@hercules/shared`).
  - estender `FilaPersistida`: adicionar `novasSeries: Record<string, NovaSerieInput>;` (após `criar`).
  - `carregar`: incluir `novasSeries: p.novasSeries ?? {}` nos dois retornos (default e catch) e no parse.
  - mudar `salvar` para `salvar(criar: CriarPend | null, novasSeries: Map<string, NovaSerieInput>, series: Map<string, SeriePatch>, concluir: string | null)` e gravar `{ criar, novasSeries: Object.fromEntries(novasSeries), series: Object.fromEntries(series), concluir }`.
  - atualizar `enfileirarCriacao`/`limparCriacao` para a nova assinatura, preservando `novasSeries` (carregar → reconstruir Map → salvar).
  - adicionar:
```ts
export function enfileirarNovaSerie(input: NovaSerieInput): void {
  const atual = carregar();
  const novas = new Map(Object.entries(atual.novasSeries));
  novas.set(input.serieId, input);
  salvar(atual.criar, novas, new Map(Object.entries(atual.series)), atual.concluir);
}
```
> Nota: a mudança de assinatura de `salvar` quebra o typecheck em `useFilaSalvamento.ts` — corrigido na Task 6. O teste tsx (`test-fila`) deve passar.
Rodar o teste → passa (todos).
- [ ] Commit: `feat(web): pendente novasSeries na fila (persistência)`.

---

## Task 6 — Fila hook: processar `novasSeries` antes dos PATCHes

**File:** `apps/web/src/features/sessao/useFilaSalvamento.ts` (modify)

- [ ] Imports: `type NovaSerieInput` de `@hercules/shared`; manter os demais.
- [ ] `Deps`: adicionar `adicionarSerie: (sessaoId: string, input: NovaSerieInput) => Promise<SessaoExecucao>;` (após `sincronizarSessao`). **Também adicionar** `sessaoId: string;` à `Deps` (o hook precisa do id da sessão para chamar `adicionarSerie`) — OU derivar do próprio `input` (não tem sessaoId). **Decisão:** incluir `sessaoId` em `NovaSerieInput`? Não — em vez disso, a Deps recebe `adicionarSerie` já fechado sobre o id na SessaoPage. **Implementação:** mudar o tipo da dep para `adicionarSerie: (input: NovaSerieInput) => Promise<SessaoExecucao>;` (a SessaoPage passa `(input) => adicionarSerie(id, input)`).
- [ ] Novo ref: `const novasSeriesPend = useRef<Map<string, NovaSerieInput>>(new Map());`.
- [ ] `persistir`: `salvar(criarPend.current, novasSeriesPend.current, pendentes.current, concluirPend.current)`.
- [ ] `recomputarStatus`: incluir `novasSeriesPend.current.size > 0` no `temPendencia`.
- [ ] No `flush`, **após** o bloco `(0) criar` e **antes** do `try` das séries, adicionar o bloco (espelha o do criar, **com o `return` no caminho fatal**):
```ts
    // (0.5) Séries adicionadas têm que existir no servidor ANTES dos PATCHes delas.
    for (const serieId of [...novasSeriesPend.current.keys()]) {
      const input = novasSeriesPend.current.get(serieId)!;
      try {
        await adicionarSerie(input);
        novasSeriesPend.current.delete(serieId);
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        novasSeriesPend.current.delete(serieId);
        persistir();
        onErroFatal(`Não foi possível adicionar a série (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false; recomputarStatus(); return;
      }
    }
```
  (Desestruturar `adicionarSerie` junto de `sincronizarSessao, registrarSerie, ...` no início do flush.)
- [ ] No `useEffect` de mount: `novasSeriesPend.current = new Map(Object.entries(p.novasSeries));`.
- [ ] Expor no retorno do hook: `enfileirarNovaSerie: (input: NovaSerieInput) => void` que faz `novasSeriesPend.current.set(input.serieId, input); persistir(); recomputarStatus(); void flush();` e adicionar à interface `Fila`.
- [ ] `cd apps/web && npm run typecheck` → o erro de `salvar` some; pode aparecer erro em `SessaoPage` (faltando dep `adicionarSerie`/uso) — resolvido na Task 7.
- [ ] `npx tsx scripts/test-fila.ts` → verde.
- [ ] Commit: `feat(web): fila cria séries adicionadas antes dos PATCHes`.

---

## Task 7 — SessaoPage: botão "Adicionar série" + wiring

**File:** `apps/web/src/routes/SessaoPage.tsx` (modify)

- [ ] Imports: adicionar `adicionarSerie` (de `sessao.api.ts`), `adicionarSerieNaSessao, adicionarSerieLocal` (de `sessao-local.ts`), `type NovaSerieInput` (de `@hercules/shared`).
- [ ] Passar a dep à fila: no `useFilaSalvamento({...})`, adicionar `adicionarSerie: (input: NovaSerieInput) => adicionarSerie(id, input),`.
- [ ] Handler (perto de `enfileirarSerieComCache`):
```ts
  function adicionarSerieNova() {
    if (!ex || ex.rotinaExercicioId == null) return;
    const serieId = novoId();
    const ultima = ex.series[ex.series.length - 1];
    const nova: SerieRegistrada = {
      id: serieId,
      numSerie: ex.series.length + 1,
      repsAlvo: ultima?.repsAlvo ?? "",
      reps: null,
      peso: ultima?.peso ?? null,
      rpe: null,
      aquecimento: false,
      concluida: false,
    };
    const reId = ex.rotinaExercicioId;
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? adicionarSerieNaSessao(old, reId, nova) : old));
    adicionarSerieLocal(id, reId, nova);
    fila.enfileirarNovaSerie({ serieId, rotinaExercicioId: reId, exercicioId: ex.exercicioId, exercicioNome: ex.exercicio.nome, repsAlvo: nova.repsAlvo, peso: nova.peso });
  }
```
- [ ] Botão sob a tabela (depois do bloco "Intervalo", dentro do `<div className="px-5 pt-4">`):
```tsx
            <button type="button" onClick={adicionarSerieNova} className="mt-3 w-full rounded-2xl border border-neutral-700 py-3 text-sm font-semibold text-neutral-300 hover:border-acento hover:text-acento">+ Adicionar série</button>
```
- [ ] `cd apps/web && npm run typecheck && npm run build` → limpo, build OK.
- [ ] `npx tsx scripts/test-fila.ts && npx tsx scripts/test-sessao-local.ts` → verde.
- [ ] Commit: `feat(web): botão Adicionar série na execução (offline + bump da ficha)`.

---

## Task 8 — Verificação final

- [ ] `corepack pnpm -r typecheck` (3 workspaces) e `corepack pnpm -r build`.
- [ ] `cd apps/api && npm run smoke:offline && npm run smoke:sessao && npm run smoke:rotinas && npm run smoke:isolamento`.
- [ ] `cd apps/web && npx tsx scripts/test-fila.ts && npx tsx scripts/test-sessao-local.ts`.
- [ ] Manual (após deploy): adicionar série online (aparece + persiste no reload + ficha cresce na próxima execução); em modo avião (adiciona, conclui, reconecta, confere que sincroniza sem duplicar e a ficha foi bumpada uma vez).

## Riscos
- **Ordem na fila:** novasSeries antes dos PATCHes — senão PATCH bate em série inexistente (404 fatal). Bloco com `return` no caminho fatal (lição da Etapa 2).
- **Bump idempotente:** só incrementa `series_alvo` na inserção real (guard de existência). Smoke cobre o 2º POST.
- **posicao_ex derivado:** das séries irmãs; fallback pra `rotina_exercicios.posicao` se não houver irmãs (não deve ocorrer).
