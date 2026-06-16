# Fichas: dias da semana (múltiplos) + próxima ficha — Design

> Spec fechada em 2026-06-16. Fatia A+B (dias da ficha + próxima ficha na home). A fatia C ("treinar offline") é separada, com spec própria.

## 1. Objetivo

- **A — Dias da semana:** uma ficha passa a ser marcada para **vários** dias da semana (Dom–Sáb), em vez do texto livre único de hoje (`dia_semana`).
- **B — Próxima ficha:** a home mostra como "próxima ficha" a marcada para **hoje** (se houver); senão, a **seguinte na rotação** à do último treino realizado (incluindo treinos inseridos manualmente no histórico).

## 2. Modelo de dados

Troca de `rotinas.dia_semana TEXT` por `rotinas.dias_semana SMALLINT[]` — array de índices de dia da semana **0–6 (0=domingo**, igual a `Date.getDay()`).

Migration:
1. `ALTER TABLE rotinas ADD COLUMN dias_semana SMALLINT[] NOT NULL DEFAULT '{}'`.
2. Backfill best-effort: para cada nome de dia reconhecido no `dia_semana` antigo, preencher o índice (mapa "domingo"→0 … "sábado"→6, com/sem acento, case-insensitive; aceita "segunda", "segunda-feira"). O que não casar fica `'{}'`.
3. `ALTER TABLE rotinas DROP COLUMN dia_semana`.

Down: recria `dia_semana TEXT`, dropa `dias_semana`.

Tipo em `packages/shared/src/index.ts`:
- `Rotina.diasSemana: number[]` (substitui `diaSemana: string | null`).
- `RotinaInput.diasSemana?: number[]`.

## 3. Backend

- `db/rotinas.ts`: `RotinaRow.dias_semana: number[]`; `toRotina` mapeia para `diasSemana`. `criar` e `atualizar` aceitam `diasSemana` (no `atualizar`, `dias_semana = COALESCE($N, dias_semana)`).
- `routes/rotinas.ts`: `POST` e `PATCH /rotinas/:id` aceitam `diasSemana?: number[]` (validar: array de inteiros 0–6, dedup; fora disso → 400).

## 4. Frontend

### Editor da ficha (`RotinaEditorPage.tsx`)
Substitui o input de texto "Dia" por 7 toggles **D S T Q Q S S** (rótulos curtos; ordem dom→sáb). Cada toggle alterna o índice em `diasSemana` e salva via `atualizarRotina(id, { diasSemana })`. Visual no padrão dos outros controles (acento quando ativo).

### Home (`FichasPage.tsx`)
- Passa a buscar também as sessões concluídas (`listarSessoesConcluidas`, ordenadas por `concluidaEm DESC`).
- Calcula a próxima ficha com a função pura `proximaFicha(rotinas, sessoesConcluidas, hoje)` (§5).
- O card "PRÓXIMA FICHA" usa essa ficha; e tanto o card quanto os itens da lista exibem os dias marcados, ex: **"Seg · Qua · Sex"** (helper `rotulosDias(diasSemana)`).

## 5. Lógica pura: `proximaFicha`

`apps/web/src/lib/proxima-ficha.ts` — sem dependência de React, testável:

```ts
export function rotulosDias(dias: number[]): string; // [1,3,5] -> "Seg · Qua · Sex"
export function proximaFicha<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number, // 0–6
): T | null;
```

Regras (nesta ordem):
1. `ordenadas = rotinas` ordenadas por `posicao` (estável).
2. `deHoje = ordenadas.filter(r => r.diasSemana.includes(hoje))`. Se houver, retorna `deHoje[0]` (primeira por posição).
3. Senão, `ultima = sessoesConcluidas[0]` (a mais recente). Se tem `rotinaId` e existe em `ordenadas` no índice `i`, retorna `ordenadas[(i + 1) % ordenadas.length]`.
4. Fallback: `ordenadas[0] ?? null` (nunca treinou, ou a ficha do último treino foi apagada).

## 6. Testes

- **Unit (`proxima-ficha`):** dia de hoje com ficha marcada → retorna a de hoje; sem ficha de hoje + último treino na ficha B → retorna C; último treino na última ficha → volta pra primeira (circular); nunca treinou → primeira; `rotulosDias` formata certo.
- **Smoke `rotinas`:** criar/atualizar ficha com `diasSemana`, conferir persistência e validação (0–6).
- typecheck (api+web) + build; `node dist/server.js` (bundle de produção sobe).

## 7. Fora de escopo

- **C — treinar offline** (auth offline, cache de leitura, criação de sessão offline): fatia própria, depois.
- A "próxima ficha" não considera se a ficha de hoje **já foi treinada hoje** (v1 simples); pode ser refinado depois.
