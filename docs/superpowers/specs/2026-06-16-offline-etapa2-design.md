# Offline — Etapa 2: iniciar treino do zero sem rede — Design

> Spec fechada em 2026-06-16. Continuação da Etapa 1 (que cacheia leitura/imagens e não desloga offline). Aqui: **iniciar** um treino do zero 100% offline, com a sessão criada localmente e sincronizada depois.

## 1. Objetivo

Sem rede, ao tocar **"Iniciar treino"** numa ficha, o app:
- Monta a sessão localmente (séries com IDs próprios, carga pré-preenchida), persiste como **sessão ativa local**, e permite treinar (registrar séries, descanso, concluir) — tudo já coberto offline pela Etapa 1 + filas.
- Ao voltar a rede, **sincroniza a criação** (a sessão e as séries passam a existir no servidor), e os registros pendentes escoam.

**Online não muda** o comportamento atual (servidor monta a sessão com a "última vez" exata).

## 2. Lógica de montagem compartilhada (DRY)

Hoje o backend (`iniciarOuRetomar`) decide, por exercício da ficha: quantas séries (`seriesAlvo` ou 3), o `num_serie`, e a carga pré-preenchida (`ultimaVez[i] ?? pesoAlvo`). Extrair essa decisão para `packages/shared/src/sessao-montagem.ts`, função **pura**:

```ts
export interface SerieMontada {
  id: string;
  rotinaExercicioId: string;
  exercicioId: string;
  exercicioNome: string;
  posicaoEx: number;
  numSerie: number;
  repsAlvo: string;
  peso: number | null;
}
export function montarSeriesDaFicha(
  exercicios: { id: string; exercicioId: string; exercicio: { nome: string }; posicao: number; seriesAlvo: number | null; repsAlvo: string | null; pesoAlvo: number | null }[],
  cargas: Record<string, number[]>, // exercicioId -> última carga por série (sem aquecimento)
  novoId: () => string,
): SerieMontada[];
```

- **Backend** (`iniciarOuRetomar`/`criarConcluida`): passa a montar via essa função (`cargas` = `ultimaVezVarios`, `novoId` = `randomUUID`), depois insere. O smoke-sessao garante paridade do online.
- **Cliente offline**: usa a mesma função (`cargas` = cache de cargas-recentes, `novoId` = `ulid`).

## 3. Cache da "última carga": `GET /api/v1/cargas-recentes`

Novo endpoint que devolve `{ [exercicioId]: number[] }` — a última carga (sem aquecimento) por exercício, de todas as fichas do usuário (reusa `ultimaVezVarios`). É um `GET /api/*`, então o SW da Etapa 1 já o cacheia (NetworkFirst). Online o app o busca (numa query) e cacheia; offline lê do cache.

## 4. Sessão ativa local (cliente)

`apps/web/src/features/sessao/sessao-local.ts`: persiste no localStorage a `SessaoExecucao` ativa criada offline + flag `sincronizada` (`hercules.sessao-local`). API: `salvarLocal`, `carregarLocal`, `marcarSincronizada`, `limparLocal`.

`iniciarSessaoOffline(rotina: RotinaDetalhe, cargas)`:
1. `novoId()` pra sessão; `montarSeriesDaFicha(rotina.exercicios, cargas, novoId)` pras séries.
2. Monta a `SessaoExecucao` (agrupando séries por exercício, igual ao `montarSessao` do backend).
3. `salvarLocal(sessao, sincronizada=false)` e enfileira a **criação** na fila (§6).

`buscarSessao(id)` e `buscarSessaoAtiva()` ganham fallback: se há sessão local com aquele `id` **não sincronizada** (ou, no caso de ativa, qualquer local), retorna a local; senão vai ao servidor. Após o sync, a local é marcada sincronizada e o servidor volta a ser a fonte.

## 5. Backend — `PUT /api/v1/sessoes/:id` (idempotente)

Body `SincronizarSessaoInput { rotinaId: string; rotinaNome: string; series: SerieMontada[] }`. Comportamento:
- Se a sessão `:id` já existe (do usuário) → retorna ela (não duplica) — torna o retry seguro.
- Senão: numa transação, descarta outra `em_andamento` do usuário (como `iniciarOuRetomar`), insere a sessão (`id`, `usuario_id`, `rotina_id`, `rotina_nome`, status `em_andamento`) e as séries com os **ids recebidos** (mapeando `SerieMontada` → colunas).
- Retorna a `SessaoExecucao`.

## 6. Fila: criação antes dos PATCHes

`useFilaSalvamento`/`fila-salvamento` ganham um terceiro pendente: **`criarSessao`** (a `SincronizarSessaoInput` + id). No flush, a ordem é: **(1) criar sessão** (`PUT /sessoes/:id`) → **(2)** PATCHes de séries → **(3)** concluir. Só envia os PATCHes depois que a criação confirmar (as séries só existem no servidor após o PUT). Ao confirmar a criação, `marcarSincronizada()`. Persistência da fila em localStorage (já existe), incluindo o novo item.

## 7. Caminho duplo (online vs offline)

O "Iniciar treino" (`RotinaEditorPage`) decide por `navigator.onLine`:
- **Online:** `iniciarSessao(id, rotinaId)` → `POST /sessoes` (atual).
- **Offline:** garante ter a ficha + cargas em cache (Etapa 1); `iniciarSessaoOffline(...)`; navega pra `/sessao/:id`.
Se offline e a ficha/cargas não estão em cache (nunca abertas online), avisa que precisa abrir a ficha online ao menos uma vez.

## 8. Testes

- **Unit (pura):** `montarSeriesDaFicha` — nº de séries por `seriesAlvo`/default 3; `num_serie` sequencial; peso `cargas[i] ?? pesoAlvo ?? null`; ids vêm do `novoId` injetado.
- **Smoke (api):** `GET /cargas-recentes` retorna o mapa esperado; `PUT /sessoes/:id` cria a sessão+séries com os ids enviados, é **idempotente** (2º PUT não duplica), e descarta outra em andamento. `smoke-sessao` (online) segue verde após o refactor da montagem.
- **Build:** typecheck + bundle de produção.
- **Manual (modo avião):** abrir ficha online uma vez (cacheia), modo avião, iniciar treino do zero, registrar séries, concluir; voltar online e confirmar que a sessão e os registros aparecem no servidor/histórico.

## 9. Riscos

- **Refactor da montagem no backend** (online) — coberto pelo `smoke-sessao`; manter o comportamento idêntico.
- **Ordem na fila** (criação → patches → concluir) — se inverter, os PATCHes batem em séries inexistentes. Teste de fila cobre a ordem.
- **Fonte da verdade local vs servidor** — a flag `sincronizada` decide; após sync, limpar/marcar pra não ler local desatualizado.
- **Conflito de sessão em andamento** — o `PUT` descarta a anterior (single-device; cenário raro).
- **Atualização do SW/app** — gotcha iOS de sempre (fechar instâncias).
