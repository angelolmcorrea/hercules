# Remover série na execução (offline + atualiza a ficha) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`).

**Goal:** Botão de remover (X) em cada série na tela de execução. Remove a série da sessão atual (renumerando as restantes), persiste offline (sincroniza ao reconectar) e **decrementa o `series_alvo` da ficha** (mínimo 1) para que as próximas execuções venham com uma série a menos. Inverso simétrico do "adicionar série".

**Architecture:** Endpoint idempotente `DELETE /api/v1/sessoes/:sessaoId/series/:serieId` que apaga a série, **renumera** as irmãs (num_serie 1..n) e — só quando apagou de fato — decrementa `series_alvo` (`GREATEST(1, COALESCE(series_alvo,3)-1)`, ownership-guarded). No cliente: remove da sessão (cache + sessão local) com renumeração local; a fila ganha um pendente `remocoes` (serieIds), enviado após `novasSeries` e antes dos PATCHes. Cancelamento esperto: remover uma série que ainda é `novasSeries` pendente (criada offline, não sincronizada) **só dropa o pendente** (nunca foi ao servidor, não decrementa); senão enfileira a remoção. Ao remover, também dropa qualquer PATCH pendente daquela série.

**Tech Stack:** Fastify+pg, React+Vite, fila em localStorage. Testes: pura via `tsx`; integração via smoke (`app.inject`).

---

## Task 1 — Pura: `removerSerieDaSessao` (+ teste)

**Files:** `apps/web/src/features/sessao/sessao-local.ts`, `apps/web/scripts/test-sessao-local.ts` (modify)

- [ ] **RED** — em `test-sessao-local.ts`, importar `removerSerieDaSessao` e adicionar (usa o helper `montar`; a ficha de teste tem `re1` com 2 séries):
```ts
t("removerSerieDaSessao tira a série e renumera as restantes (imutável)", () => {
  const sessao = montar({ ex1: [42, 44] });
  const ex0 = sessao.exercicios[0]!;
  const idRemover = ex0.series[0]!.id;
  const out = removerSerieDaSessao(sessao, "re1", idRemover);
  const exOut = out.exercicios[0]!;
  assert.equal(exOut.series.length, ex0.series.length - 1);
  assert.equal(exOut.series.some((s) => s.id === idRemover), false);
  assert.deepEqual(exOut.series.map((s) => s.numSerie), [1]); // renumerado
  assert.equal(sessao.exercicios[0]!.series.length, 2); // original intacto
});
t("removerSerieDaSessao com série inexistente não altera nada", () => {
  const sessao = montar({});
  assert.deepEqual(removerSerieDaSessao(sessao, "re1", "naoexiste"), sessao);
});
```
Rodar `cd apps/web && npx tsx scripts/test-sessao-local.ts` → falha (export não existe).
- [ ] **GREEN** — em `sessao-local.ts` (perto de `adicionarSerieNaSessao`):
```ts
// PURA: remove uma série do exercício (por rotinaExercicioId) e renumera as restantes (imutável).
export function removerSerieDaSessao(
  sessao: SessaoExecucao,
  rotinaExercicioId: string,
  serieId: string,
): SessaoExecucao {
  return {
    ...sessao,
    exercicios: sessao.exercicios.map((ex) => {
      if (ex.rotinaExercicioId !== rotinaExercicioId) return ex;
      const series = ex.series
        .filter((s) => s.id !== serieId)
        .map((s, i) => ({ ...s, numSerie: i + 1 }));
      return { ...ex, series };
    }),
  };
}

// Reflete a remoção na sessão local persistida (offline, não-sincronizada).
export function removerSerieLocal(sessaoId: string, rotinaExercicioId: string, serieId: string): void {
  const local = carregarLocal();
  if (local && local.sessao.id === sessaoId && !local.sincronizada) {
    salvarLocal(removerSerieDaSessao(local.sessao, rotinaExercicioId, serieId), false);
  }
}
```
> Nota: a série inexistente — `filter` mantém tudo e `map` renumera; pra "não altera nada" quando o id não existe, o resultado tem os mesmos numSerie (já eram 1..n), então `deepEqual` passa. (Se a ficha de teste tiver séries já 1..n contíguas, ok.)
Rodar o teste → passa.
- [ ] Commit: `feat(web): removerSerieDaSessao pura + removerSerieLocal`.

---

## Task 2 — Backend: `removerSerie` + rota DELETE + smoke

**Files:** `apps/api/src/db/sessoes.ts`, `apps/api/src/routes/sessoes.ts`, `apps/api/scripts/smoke-offline.ts` (modify)

- [ ] **db/sessoes.ts** — adicionar (espelha `adicionarSerie`; transação):
```ts
// Remove uma série da sessão em andamento. Idempotente (série inexistente → no-op).
// Renumera as irmãs (num_serie 1..n) e, só quando apagou de fato, decrementa o
// series_alvo da ficha (mínimo 1). Ownership-guarded.
export async function removerSerie(
  usuarioId: string,
  sessaoId: string,
  serieId: string,
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }

    const alvo = await client.query<{ rotina_exercicio_id: string | null }>(
      `SELECT rotina_exercicio_id FROM series_registradas WHERE id = $1 AND sessao_id = $2`,
      [serieId, sessaoId],
    );
    const reId = alvo.rows[0]?.rotina_exercicio_id ?? null;
    const del = await client.query(`DELETE FROM series_registradas WHERE id = $1 AND sessao_id = $2`, [serieId, sessaoId]);
    if ((del.rowCount ?? 0) > 0 && reId) {
      // renumera as restantes do exercício
      await client.query(
        `WITH ord AS (
           SELECT id, ROW_NUMBER() OVER (ORDER BY num_serie) AS rn
             FROM series_registradas WHERE sessao_id = $1 AND rotina_exercicio_id = $2
         )
         UPDATE series_registradas sr SET num_serie = ord.rn FROM ord WHERE sr.id = ord.id`,
        [sessaoId, reId],
      );
      // decrementa o alvo da ficha (mínimo 1), ownership-guarded
      await client.query(
        `UPDATE rotina_exercicios re SET series_alvo = GREATEST(1, COALESCE(re.series_alvo, 3) - 1)
          WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)`,
        [reId, usuarioId],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally { client.release(); }
  return buscar(usuarioId, sessaoId);
}
```
- [ ] **routes/sessoes.ts** — registrar após o `POST /api/v1/sessoes/:sessaoId/series`:
```ts
  // DELETE /api/v1/sessoes/:sessaoId/series/:serieId — remove série da execução (idempotente; decrementa ficha)
  app.delete("/api/v1/sessoes/:sessaoId/series/:serieId", async (req, reply) => {
    const { sessaoId, serieId } = req.params as { sessaoId: string; serieId: string };
    const s = await sessoesDb.removerSerie(req.usuario!.id, sessaoId, serieId);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });
```
- [ ] **smoke-offline.ts** — após o bloco do "adicionar série" (e antes do `DELETE /sessoes/${sAtivaId}` de cleanup), adicionar: usa a sessão `sAtivaId` que já recebeu a série `novaId` e teve `series_alvo` incrementado. Remove `novaId`, confere série some + count volta + `series_alvo` decrementado + idempotência:
```ts
// === DELETE /sessoes/:id/series/:serieId (remover série) ===
const alvoAntesRem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
const countAntesRem = ((await app.inject({ method: "GET", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } })).json() as { exercicios: { series: unknown[] }[] }).exercicios[0]!.series.length;
const rem = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}/series/${novaId}`, headers: { cookie } });
check("remover série => 200", rem.statusCode === 200, rem.statusCode);
const remJson = rem.json() as { exercicios: { series: { id: string; numSerie: number }[] }[] };
check("série removida da sessão", remJson.exercicios[0]!.series.some((s) => s.id === novaId) === false);
check("count voltou", remJson.exercicios[0]!.series.length === countAntesRem - 1, remJson.exercicios[0]!.series.length);
check("num_serie renumerado 1..n", remJson.exercicios[0]!.series.every((s, i) => s.numSerie === i + 1));
const alvoDepRem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("series_alvo decrementado", (alvoDepRem ?? 0) === (alvoAntesRem ?? 1) - 1, `${alvoAntesRem} -> ${alvoDepRem}`);
const rem2 = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}/series/${novaId}`, headers: { cookie } });
check("2ª remoção => 200 (idempotente)", rem2.statusCode === 200, rem2.statusCode);
const alvo2Rem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("2ª remoção não re-decrementa", (alvo2Rem ?? 0) === (alvoDepRem ?? 0), `${alvoDepRem} -> ${alvo2Rem}`);
```
> Confirme o shape do `GET /rotinas/:id` (campo `seriesAlvo`) — mesmo usado no bloco do add.
- [ ] `cd apps/api && npm run smoke:offline && npm run smoke:sessao && npm run typecheck` → tudo verde.
- [ ] Commit: `feat(api): DELETE /sessoes/:id/series/:serieId — remover série idempotente + renumera + decrementa ficha`.

---

## Task 3 — Cliente: `removerSerie` na API

**File:** `apps/web/src/features/sessao/sessao.api.ts` (modify)

- [ ] Adicionar:
```ts
export const removerSerie = (sessaoId: string, serieId: string): Promise<SessaoExecucao> =>
  apiFetch(`/api/v1/sessoes/${encodeURIComponent(sessaoId)}/series/${encodeURIComponent(serieId)}`, { method: "DELETE" });
```
- [ ] `cd apps/web && npm run typecheck` → limpo.
- [ ] Commit: `feat(web): removerSerie na API de sessão`.

---

## Task 4 — Fila: pendente `remocoes` + `enfileirarRemocao` (+ teste)

**Files:** `apps/web/src/features/sessao/fila-salvamento.ts`, `apps/web/scripts/test-fila.ts` (modify)

- [ ] **RED** — em `test-fila.ts`, importar `enfileirarRemocao` e adicionar (com stub de localStorage):
```ts
t("enfileirarRemocao: série do servidor entra em remocoes e dropa PATCH pendente", () => {
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; }, clear: () => {}, key: () => null, length: 0,
  } as Storage;
  limpar();
  // tem um PATCH pendente pra s1
  salvar(null, new Map(), new Map(), new Map([["s1", { peso: 50 }]]), null);
  enfileirarRemocao("s1");
  const f = carregar();
  assert.deepEqual(f.remocoes, ["s1"]);
  assert.equal(f.series.s1, undefined); // PATCH dropado
});
t("enfileirarRemocao: série ainda em novasSeries só dropa o pendente (não vai pro servidor)", () => {
  limpar();
  const nova = { serieId: "ns1", rotinaExercicioId: "re1", exercicioId: "ex1", exercicioNome: "x", repsAlvo: "8", peso: 50 };
  enfileirarNovaSerie(nova);
  enfileirarRemocao("ns1");
  const f = carregar();
  assert.equal(f.novasSeries.ns1, undefined); // criação cancelada
  assert.deepEqual(f.remocoes, []); // nada a remover no servidor
});
```
> Atenção: o 1º teste chama `salvar(...)` com a NOVA assinatura (ver abaixo). Ajuste a ordem dos args conforme implementado.
Rodar `cd apps/web && npx tsx scripts/test-fila.ts` → falha.
- [ ] **GREEN** — em `fila-salvamento.ts`:
  - estender `FilaPersistida`: adicionar `remocoes: string[];` (após `novasSeries`).
  - `carregar`: incluir `remocoes: p.remocoes ?? []` nos 3 retornos.
  - mudar `salvar` para `salvar(criar, novasSeries, remocoes: string[], series, concluir)` e gravar `remocoes` no objeto.
  - atualizar `enfileirarCriacao`, `limparCriacao`, `enfileirarNovaSerie` para a nova assinatura, preservando `remocoes` (carregar → passar `atual.remocoes`).
  - adicionar:
```ts
export function enfileirarRemocao(serieId: string): void {
  const atual = carregar();
  const series = new Map(Object.entries(atual.series));
  series.delete(serieId); // dropa PATCH pendente da série removida
  if (atual.novasSeries[serieId]) {
    // série criada offline e ainda não sincronizada: cancela a criação, não vai ao servidor
    const novas = new Map(Object.entries(atual.novasSeries));
    novas.delete(serieId);
    salvar(atual.criar, novas, atual.remocoes, series, atual.concluir);
    return;
  }
  const remocoes = atual.remocoes.includes(serieId) ? atual.remocoes : [...atual.remocoes, serieId];
  salvar(atual.criar, new Map(Object.entries(atual.novasSeries)), remocoes, series, atual.concluir);
}
```
> Nota: a mudança de assinatura de `salvar` quebra o typecheck em `useFilaSalvamento.ts` — corrigido na Task 5. O teste tsx deve passar.
Rodar o teste → passa (todos).
- [ ] Commit: `feat(web): pendente remocoes na fila + enfileirarRemocao (cancela novasSeries/PATCH)`.

---

## Task 5 — Fila hook: processar `remocoes` + expor `enfileirarRemocao`

**File:** `apps/web/src/features/sessao/useFilaSalvamento.ts` (modify)

- [ ] `Deps`: adicionar `removerSerie: (serieId: string) => Promise<SessaoExecucao>;` (após `adicionarSerie`).
- [ ] `Fila`: adicionar `enfileirarRemocao: (serieId: string) => void;`.
- [ ] Novo ref: `const remocoesPend = useRef<string[]>([]);`.
- [ ] `persistir`: `salvar(criarPend.current, novasSeriesPend.current, remocoesPend.current, pendentes.current, concluirPend.current)`.
- [ ] `recomputarStatus`: incluir `remocoesPend.current.length > 0` no `temPendencia`.
- [ ] No `flush`, **após** o bloco `(0.5) novasSeries` e **antes** do loop de PATCHes, adicionar (mesmo padrão, com `return` nos dois caminhos de erro):
```ts
    // (0.6) Remoções de séries do servidor.
    for (const serieId of [...remocoesPend.current]) {
      try {
        await removerSerie(serieId);
        remocoesPend.current = remocoesPend.current.filter((x) => x !== serieId);
        persistir();
        tentativa.current = 0;
      } catch (err) {
        if (ehRetentavel(err)) { enviando.current = false; recomputarStatus(); agendarRetry(); return; }
        remocoesPend.current = remocoesPend.current.filter((x) => x !== serieId);
        persistir();
        onErroFatal(`Não foi possível remover a série (erro ${err instanceof ApiError ? err.status : "de rede"})`);
        enviando.current = false; recomputarStatus(); return;
      }
    }
```
  (Desestruturar `removerSerie` junto dos outros no início do flush.)
- [ ] No `useEffect` de mount: `remocoesPend.current = p.remocoes;` (após `novasSeriesPend.current = ...`).
- [ ] Implementar e expor `enfileirarRemocao`:
```ts
  const enfileirarRemocao = useCallback((serieId: string) => {
    // espelha enfileirarRemocao do módulo puro no estado em memória
    pendentes.current.delete(serieId);
    if (novasSeriesPend.current.has(serieId)) {
      novasSeriesPend.current.delete(serieId);
    } else if (!remocoesPend.current.includes(serieId)) {
      remocoesPend.current = [...remocoesPend.current, serieId];
    }
    persistir();
    recomputarStatus();
    void flush();
  }, [flush, persistir, recomputarStatus]);
```
  e adicionar ao retorno: `return { enfileirarSerie, enfileirarNovaSerie, enfileirarRemocao, enfileirarConcluir, status };`.
- [ ] `cd apps/web && npm run typecheck` → erro de `salvar` some; pode sobrar erro em `SessaoPage` (faltando dep `removerSerie`/uso) — resolvido na Task 6. `npx tsx scripts/test-fila.ts` → verde.
- [ ] Commit: `feat(web): fila processa remoções de série antes dos PATCHes`.

---

## Task 6 — SessaoPage: botão remover (X) por série

**File:** `apps/web/src/routes/SessaoPage.tsx` (modify)

- [ ] Imports: `removerSerie` (de `sessao.api.ts`), `removerSerieDaSessao, removerSerieLocal` (de `sessao-local.ts`).
- [ ] Dep na fila: `removerSerie: (serieId: string) => removerSerie(id, serieId),`.
- [ ] Handler (perto de `adicionarSerieNova`):
```ts
  function removerSerieNova(serieId: string) {
    if (!ex || ex.rotinaExercicioId == null) return;
    const reId = ex.rotinaExercicioId;
    qc.setQueryData<SessaoExecucao>(["sessao", id], (old) => (old ? removerSerieDaSessao(old, reId, serieId) : old));
    removerSerieLocal(id, reId, serieId);
    fila.enfileirarRemocao(serieId);
  }
```
- [ ] Passar pra `SerieRow` a prop de remoção e renderizar um X. Atualizar a assinatura de `SerieRow` pra receber `onRemover?: () => void` e `podeRemover: boolean`, e renderizar um botão X numa nova célula (ou ao lado do ✓) só quando `podeRemover`:
  - No componente `SerieRow`, adicionar ao tipo de props: `podeRemover: boolean; onRemover: () => void;`.
  - Renderizar (ex.: ao final da linha, após a célula do ✓, ou numa célula extra):
```tsx
      <td className="py-1.5 text-center">
        {podeRemover && (
          <button type="button" onClick={onRemover} aria-label="remover série" className="text-neutral-600 hover:text-red-400">✕</button>
        )}
      </td>
```
  - Adicionar um `<th></th>` vazio no cabeçalho da tabela pra alinhar a coluna.
  - No `.map` das séries: `podeRemover={ex.series.length > 1}` e `onRemover={() => removerSerieNova(s.id)}`.
- [ ] `cd apps/web && npm run typecheck && npm run build` → limpo, build OK.
- [ ] `npx tsx scripts/test-fila.ts && npx tsx scripts/test-sessao-local.ts` → verde.
- [ ] Commit: `feat(web): botão remover série (X) na execução (offline + decrementa ficha)`.

---

## Task 7 — Verificação final

- [ ] `corepack pnpm -r typecheck` e `corepack pnpm -r build`.
- [ ] `cd apps/api && npm run smoke:offline && npm run smoke:sessao && npm run smoke:rotinas && npm run smoke:isolamento`.
- [ ] `cd apps/web && npx tsx scripts/test-fila.ts && npx tsx scripts/test-sessao-local.ts`.
- [ ] Manual (após deploy): remover série online (some + ficha encolhe na próxima); remover série adicionada offline antes de sincronizar (cancela, não vai ao servidor); remover online com reconexão (idempotente, decrementa uma vez).

## Riscos
- **Ordem na fila:** remoções após novasSeries, antes dos PATCHes; caminho de erro com `return` (lição da Etapa 2).
- **Cancelar criação offline:** remover uma série ainda em `novasSeries` dropa o pendente (não vai ao servidor, não decrementa). Coberto por teste.
- **Decremento idempotente:** só quando o DELETE apaga de fato (rowCount>0). `GREATEST(1, ...)` evita ir abaixo de 1. Smoke cobre 2ª remoção.
- **Renumeração:** servidor renumera num_serie; cliente renumera localmente (pura). PATCHes são por id, não por num_serie — não afetados.
