# Fatia 6 — Evolução (progressão de carga por exercício) — Design

> Spec fechada em 2026-06-17. Entrega a aba de progressão prevista no design geral (§Fatia 6): gráficos de carga máx, 1RM (Epley) e volume, além do PR de carga, **por exercício**. Leitura de histórico; não mexe na execução nem no offline de escrita.

## 1. Objetivo

A partir do detalhe de um exercício, o usuário abre uma tela de **Evolução** que mostra, com base nas séries que ele já registrou nesse exercício:

- **PR de carga:** a maior carga já levantada (com as reps daquela série).
- **Três gráficos de linha** (um ponto por sessão, eixo X = data): **carga máx**, **1RM estimado (Epley)** e **volume**.
- **Filtro de período:** 1 mês / 3 meses / tudo (default **3 meses**).

Só entram séries **concluídas, não-aquecimento**, com `peso` e `reps` preenchidos. Aquecimento nunca polui recorde nem gráfico.

## 2. Navegação

- Botão **"Ver evolução"** em `ExercicioDetalhePage`.
- Rota nova `/exercicios/:id/evolucao` → `ExercicioEvolucaoPage`.
- **Sem** aba de lista global de evolução nesta fatia (decisão de escopo; pode vir depois).

## 3. Lógica de domínio (`packages/shared/src/evolucao.ts`, pura + testada)

Entrada já filtrada (concluídas, sem aquecimento, `peso`/`reps` não-nulos). Funções puras, sem dependência de React nem de Date "agora" (período é aplicado no SQL, §5):

```ts
export interface SerieEvolucao {
  sessaoId: string;
  data: string;        // ISO da sessão (concluida_em)
  peso: number;        // kg, > 0
  reps: number;        // > 0
}
export interface PontoEvolucao {
  sessaoId: string;
  data: string;        // ISO
  cargaMax: number;    // maior peso da sessão
  um_rm: number;       // maior Epley da sessão
  volume: number;      // Σ peso*reps da sessão
}
export interface PR { peso: number; reps: number; data: string; }

export function epley(peso: number, reps: number): number;      // peso * (1 + reps/30)
export function agregarPorSessao(series: SerieEvolucao[]): PontoEvolucao[]; // 1 ponto/sessão, ordenado por data asc
export function calcularPR(series: SerieEvolucao[]): PR | null;  // maior peso; empate → mais reps
```

- `agregarPorSessao`: agrupa por `sessaoId`; por sessão calcula `cargaMax = max(peso)`, `um_rm = max(epley(peso,reps))`, `volume = Σ peso*reps`; ordena por `data` ascendente.
- `calcularPR`: maior `peso`; em empate de carga, vence a série de **mais reps**; se ainda empatar, a primeira. `null` se a lista vazia.
- `um_rm` arredondado a 1 casa na borda de exibição (front), não no cálculo.

## 4. Backend — consulta (`apps/api/src/db/evolucao.ts`)

`buscarEvolucao(usuarioId: string, exercicioId: string, periodo: '1m' | '3m' | 'tudo'): Promise<SerieEvolucao[]>`

Query sobre `series_registradas sr JOIN sessoes s ON s.id = sr.sessao_id`, no padrão multiusuário já usado em `ultimaVezVarios`:

```sql
SELECT sr.sessao_id, s.concluida_em AS data, sr.peso, sr.reps
FROM series_registradas sr
JOIN sessoes s ON s.id = sr.sessao_id
WHERE s.usuario_id = $1
  AND sr.exercicio_id = $2
  AND s.status = 'concluida'
  AND sr.aquecimento = false
  AND sr.concluida = true
  AND sr.peso IS NOT NULL AND sr.peso > 0
  AND sr.reps IS NOT NULL AND sr.reps > 0
  -- filtro de período (omitido quando 'tudo'):
  AND s.concluida_em >= now() - $3::interval   -- '1 month' | '3 months'
ORDER BY s.concluida_em ASC
```

Usa o índice existente `ix_series_exercicio`. `peso` (NUMERIC) e `reps` chegam como string/number → o `db` converte pra `number` antes de devolver `SerieEvolucao`.

## 5. Backend — rota (`apps/api/src/routes/exercicios.ts`)

`GET /api/v1/exercicios/:id/evolucao?periodo=1m|3m|tudo` (autenticada, `usuario_id` do token):

1. Valida `periodo` (default `3m` se ausente/invalido).
2. `series = buscarEvolucao(usuarioId, id, periodo)`.
3. Responde:

```ts
{
  pr: PR | null,                 // calcularPR(series)
  pontos: PontoEvolucao[],       // agregarPorSessao(series)
}
```

O cálculo roda no servidor, reusando as funções puras de `packages/shared`. Payload enxuto; o front não recebe séries cruas.

## 6. Front — `features/evolucao/`

- `evolucao.api.ts`: `buscarEvolucao(exercicioId, periodo)` → `{ pr, pontos }` (React Query, `queryKey: ['evolucao', exercicioId, periodo]`).
- `ExercicioEvolucaoPage` (`routes/`): header com nome do exercício, card de PR, seletor de período (1m/3m/tudo, default 3m via estado local), e os três gráficos.
- Gráficos com **Recharts** (`LineChart`/`Line`/`XAxis`/`YAxis`/`Tooltip`/`ResponsiveContainer`) — instalar a dependência em `apps/web`. Componente `GraficoEvolucao` reutilizado 3x (recebe `pontos`, `chave: 'cargaMax'|'um_rm'|'volume'`, rótulo e unidade).
- Eixo X = data (formatada curta, ex. `dd/MM`); tooltip com data completa e valor.

## 7. Casos de borda

- **Sem séries no período** (`pontos` vazio): estado vazio — "Sem dados ainda. Registre treinos com esse exercício pra ver sua evolução." PR oculto.
- **1 só sessão:** Recharts mostra o ponto único (sem linha visível). Aceitável.
- **Offline:** Evolução é **leitura de histórico** — **não** entra na fila de sync. React Query serve do cache se houver; offline sem cache → aviso "Precisa de conexão pra ver a evolução." Não há escrita, então nada a sincronizar.
- **Período sem dados mas histórico existe** (ex.: treinou há 6 meses, filtro 1m): mesmo estado vazio; trocar pra "Tudo" mostra.

## 8. Testes

- **Unit (pura, `evolucao.test.ts`):**
  - `epley`: valor conhecido (100×10 → 133.33).
  - `agregarPorSessao`: 1 ponto por sessão; `cargaMax`/`um_rm`/`volume` corretos com múltiplas séries; ordenação por data; lista vazia → `[]`.
  - `calcularPR`: maior carga; empate de carga → mais reps; lista vazia → `null`.
  - (Filtro aquecimento/concluída/nulos é responsabilidade do SQL — a função assume entrada limpa; documentar no teste.)
- **Smoke (api):** `GET /exercicios/:id/evolucao` retorna `{ pr, pontos }` coerentes pra um exercício semeado com 2 sessões; respeita `periodo`; exclui aquecimento; 401 sem auth; exercício sem séries → `{ pr: null, pontos: [] }`.
- **Build:** typecheck + bundle de produção (com Recharts no bundle).
- **Manual:** abrir um exercício treinado, "Ver evolução", conferir PR e os 3 gráficos; trocar período; abrir exercício nunca treinado → estado vazio.

## 9. Riscos / atenção

- **Tamanho do bundle:** Recharts não é leve. Importar só os módulos usados; conferir o tamanho do bundle pós-build (PWA). Se pesar demais, avaliar lazy-load da página de evolução.
- **`peso` NUMERIC como string:** o driver `pg` devolve `NUMERIC` como string — converter pra `number` na camada `db`, senão os cálculos concatenam.
- **Fuso/data:** agrupar por `sessao_id` (não por dia-calendário) evita ambiguidade de fuso; cada sessão é um ponto. Duas sessões no mesmo dia = dois pontos (correto).
- **`um_rm` é estimativa:** rotular como "1RM estimado" na UI pra não sugerir teste real de 1RM.
