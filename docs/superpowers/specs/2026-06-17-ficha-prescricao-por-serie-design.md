# Ficha — prescrição por série + atalho de evolução — Design

> Spec fechada em 2026-06-17. Hoje a ficha guarda reps/peso **únicos** por exercício (mesmo valor pra todas as séries). Aqui: cada série da ficha passa a ter **reps e carga próprios** (prescrição por série), com o editor parecido com a tela de execução, e um atalho **"Ver evolução"** na linha do exercício.

## 1. Objetivo

No editor de ficha (`RotinaEditorPage`), ao abrir um exercício — já existente ou recém-adicionado — em vez de 4 campos únicos (séries/reps/peso/descanso), o usuário vê uma **lista de séries editáveis** (nº, reps, carga), podendo:
- ajustar reps e carga **por série**;
- **adicionar** e **remover** séries (mín. 1, máx. 12);
- definir o **descanso** (único por exercício, inalterado).

E, na linha de cada exercício da ficha, um botão **"Ver evolução"** à direita que abre `/exercicios/:id/evolucao`.

**Fora de escopo:** aquecimento e RPE na prescrição (continuam só na execução). Não se mexe na tela de execução além da montagem da sessão.

## 2. Modelo de dados

Nova tabela (1 linha por série planejada):

```sql
CREATE TABLE rotina_exercicio_series (
  id                  TEXT PRIMARY KEY,
  rotina_exercicio_id TEXT NOT NULL REFERENCES rotina_exercicios(id) ON DELETE CASCADE,
  num_serie           SMALLINT NOT NULL,
  reps_alvo           TEXT,
  peso_alvo           NUMERIC(6,2),
  UNIQUE (rotina_exercicio_id, num_serie)
);
CREATE INDEX ix_res_re ON rotina_exercicio_series (rotina_exercicio_id);
```

**Migração (preserva as fichas atuais):** cada `rotina_exercicios` vira N séries (`GREATEST(series_alvo, 1)`, default 3) com os `reps_alvo`/`peso_alvo` de hoje repetidos:

```sql
INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
SELECT gen_random_uuid()::text, re.id, gs.n, re.reps_alvo, re.peso_alvo
  FROM rotina_exercicios re
  CROSS JOIN LATERAL generate_series(1, GREATEST(COALESCE(re.series_alvo, 3), 1)) AS gs(n);
```

**Colunas únicas legadas** (`reps_alvo`, `peso_alvo` em `rotina_exercicios`) **não são removidas** (evita risco/rollback fácil), mas deixam de ser fonte da verdade. `series_alvo` passa a ser mantido sincronizado com a contagem de séries (defensivo, pra quem ainda leia). `descanso_seg` segue em `rotina_exercicios`.

Down migration: `DROP TABLE rotina_exercicio_series`.

## 3. Contrato (shared)

```ts
export interface SerieAlvo {
  numSerie: number;        // 1..N, contíguo
  repsAlvo: string | null; // número único normalizado (regra reps_alvo)
  pesoAlvo: number | null; // kg
}
```

- `RotinaExercicio` ganha `series: SerieAlvo[]` (ordenado por `numSerie`). Mantém `seriesAlvo`/`repsAlvo`/`pesoAlvo`/`descansoSeg` por compat de tipo, mas o front passa a usar `series`.
- `RotinaExercicioInput` ganha `series?: { repsAlvo: string | null; pesoAlvo: number | null }[]` (ordem = num_serie). No POST, se ausente, o backend cria o default (3 séries, reps `"12"`, peso `null`).
- Patch do vínculo (PATCH) aceita `series?: { repsAlvo, pesoAlvo }[]` — **full replace** (a lista enviada substitui todas as séries).

## 4. Backend (`apps/api/src/db/rotinas.ts` + rota)

- **Leitura** (`listarExercicios`/`buscarComExercicios`): após carregar os vínculos, busca as séries de cada um (`SELECT ... FROM rotina_exercicio_series WHERE rotina_exercicio_id = ANY($1) ORDER BY rotina_exercicio_id, num_serie`) e popula `series`. `peso_alvo` (NUMERIC) → `Number()`.
- **`adicionarExercicio`**: numa transação, insere o vínculo e as séries. Séries = `input.series` (normaliza reps por série via `normalizarReps`) ou o default (3×). `num_serie` = índice+1. Mantém `series_alvo` = nº de séries.
- **`atualizarExercicio`**: se `patch.series` veio, numa transação faz **delete-all + insert** das séries daquele vínculo (renumera `num_serie` 1..N) e atualiza `series_alvo`. Os outros campos (`posicao`, `descansoSeg`) seguem o update dinâmico atual. Posse herdada da rotina pai, como hoje.
- Geração de id das séries: `randomUUID()` no Node (não exige id do cliente — full replace torna id por série irrelevante).
- Validação: 1 ≤ nº de séries ≤ 12; reps por série normalizado (número único, regra do RUNBOOK).

## 5. Montagem da sessão (`packages/shared/src/sessao-montagem.ts`)

`MontarExercicio` troca os campos únicos por `series: SerieAlvo[]`. `montarSeriesDaFicha` passa a iterar as séries da ficha:

```ts
for (const re of exercicios) {
  const pesos = cargas[re.exercicioId] ?? []; // última vez (por série, sem aquecimento)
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
```

Regra de pré-carga confirmada: **última vez > prescrição** (mantém o comportamento atual; a prescrição da série substitui o antigo `pesoAlvo` único como fallback). Funciona offline igual (as `series` vêm no `RotinaDetalhe` cacheado).

## 5b. Sincronização execução -> ficha (decisão 2026-06-17)

O comportamento existente "adicionar/remover série durante o treino ajusta a ficha" é **mantido** sobre o novo modelo. Em `apps/api/src/db/sessoes.ts`:
- `adicionarSerie`: além de inserir a série na sessão, **insere uma linha em `rotina_exercicio_series`** (num_serie = max+1 da prescrição; `reps_alvo` = reps da série; `peso_alvo` = carga da série) e realinha `series_alvo` = contagem real. Só se a rotina for do usuário.
- `removerSerie`: **remove a última série da prescrição** (maior `num_serie`, respeitando o mínimo de 1) e realinha `series_alvo`.

Assim a ficha "aprende" com o treino (como antes), agora refletindo na fonte da verdade nova. Tudo dentro da transação já existente dessas funções.

E ao **registrar a carga** de uma série no treino em andamento (`registrarSerie` → `sincronizarPesoAlvo`), a ficha aprende a carga **por série**: a k-ésima série de trabalho da sessão (ordenada por `num_serie`, sem aquecimento) define o `peso_alvo` da k-ésima série da prescrição. Mantém também o `peso_alvo` legado (top set) por compatibilidade. Só vale pro treino em andamento (editar histórico não mexe na ficha).

## 6. Front — editor (`RotinaEditorPage`, `LinhaExercicio`)

- Estado local `series: { repsAlvo: string; pesoAlvo: string }[]` inicializado de `ve.series`.
- Render: lista de linhas, cada uma com **nº**, input **reps** (numérico) e input **carga** (decimal). Layout estilo `SerieRow` da execução, sem os controles de execução (concluir/RPE/aquecimento/cronômetro).
- **"+ Adicionar série"** (até 12): nova linha copia reps/peso da última (menos digitação). **Remover** por linha (some quando resta 1).
- Campo **Descanso** (único) permanece.
- **Salvar** manda `{ series: series.map(s => ({ repsAlvo: s.reps || null, pesoAlvo: s.peso === "" ? null : Number(s.peso) })), descansoSeg, posicao }` via `atualizarVinculo`.
- Resumo colapsado: ex. "3 séries · 12,10,8 reps" (ou contagem simples se preferir) — derivado de `series`.
- Adicionar exercício novo: entra com 3 séries default e já abre pra ajuste.

## 7. Front — atalho "Ver evolução"

Na linha colapsada do exercício, à **direita**, um botão/ícone (gráfico) que linka `/exercicios/:id/evolucao`. Como o cabeçalho hoje é um único `<button>` de toggle, reestruturar: o toggle ocupa o espaço do nome/thumb e o **Link de evolução fica fora do button** (evita `<a>` dentro de `<button>`), num flex. `aria-label="Ver evolução"`.

## 8. Casos de borda

- Exercício recém-criado: 3 séries default; usuário ajusta.
- Mínimo 1 série (não dá pra remover a última); máximo 12.
- Reps/peso vazios: permitidos (série "a definir") — viram `null`; na montagem caem pro fallback de carga e reps `""`.
- Fichas migradas: aparecem com N séries iguais (idênticas ao que mostravam antes) — nenhuma regressão visível.

## 9. Testes

- **Unit (`sessao-montagem.test.ts`, já existe — atualizar):** `montarSeriesDaFicha` com `series` por exercício — nº de séries = `series.length`; `numSerie` sequencial; `repsAlvo`/`peso` por série; `peso = cargas[i] ?? series[i].pesoAlvo ?? null` (última vez > prescrição); exercício com 1 série; lista vazia.
- **Smoke (api, `smoke-rotinas`)**: adicionar exercício com `series` → ler de volta na ordem; PATCH com `series` substitui (full replace) e renumera; contagem reflete em `series_alvo`; migração popula a partir de vínculo legado (cobrir num fixture). Isolamento por usuário mantido.
- **Build:** typecheck dos 3 pacotes + bundle web. `smoke:sessao` (online) segue verde após o refactor da montagem.
- **Manual:** abrir ficha existente (séries vieram da migração), editar reps/carga de uma série, adicionar/remover série, salvar; iniciar treino e conferir que as séries/cargas batem (última vez tem prioridade); clicar "Ver evolução".

## 10. Riscos

- **Refactor de `montarSeriesDaFicha`** muda a assinatura de `MontarExercicio` (online + offline). Cobrir com unit + `smoke:sessao`; manter paridade.
- **Migração** com `gen_random_uuid()` exige a função disponível (nativa no PG ≥13; a VM roda PG 18). Sem dado perdido (só popula).
- **Full replace das séries** no PATCH: garantir transação (delete+insert) pra não deixar exercício sem séries em caso de falha parcial.
- **Sincronizar `series_alvo`** com a contagem pra não confundir leitores legados.
- **Deploy**: front novo depende do backend novo (`series` no payload) — deploy é atômico (build+restart), sem janela de incompatibilidade relevante (single-user).
- **Cache PWA**: gotcha de sempre — fechar instâncias / Ctrl+Shift+R pro SW novo assumir.
