# Histórico — resumo + versão completa — Design

> Spec fechada em 2026-06-19. Entrega A (independente). O detalhe de um treino no histórico (`SessaoDetalhePage`) hoje lista TODAS as séries (tabelas editáveis). Aqui: abrir em **resumo** e revelar a versão completa sob demanda.

## Objetivo

Ao abrir um treino no histórico:
- **Resumo (default):** stats no topo (tempo, séries, volume) + cada exercício numa linha com **nº de séries** e a **melhor série** (peso × reps).
- Botão **"Ver versão completa"** revela as tabelas editáveis atuais (registro série a série, com edição por `onBlur` — comportamento inalterado).

## Dados

`SessaoDetalhePage` usa `buscarSessao(id)` → `SessaoExecucao`. Hoje esse tipo não traz `concluidaEm` (só `iniciadaEm`), então a **duração** não é calculável no detalhe.

- **shared:** adicionar `concluidaEm?: string | null` a `SessaoExecucao`.
- **backend (`db/sessoes.ts`):** `montarConcluida` passa a preencher `concluidaEm` — incluir `concluida_em` no `SELECT` de `buscarSessaoRow`/`SessaoRow` e propagar. `montarSessao` (treino em andamento) deixa `concluidaEm: null`.
- Duração = `concluidaEm − iniciadaEm` (só quando `concluidaEm` existe; senão o card de tempo é omitido).

## Cálculo do resumo (front, funções puras)

Em `apps/web/src/features/historico/resumo.ts` (novo), sobre `ExercicioSessao[]`:
- `seriesValidas(ex)` = séries com `concluida` e `!aquecimento` e `peso`/`reps` não-nulos.
- **Por exercício:** `nSeries` = contagem das séries (todas registradas, como na tabela) e `melhor` = a série de maior `peso` (empate → maior `reps`) entre as válidas → `{ peso, reps } | null`.
- **Totais:** `volume` = Σ `peso×reps` das válidas de todos os exercícios; `series` = total de séries válidas.
- Reaproveita o critério de "melhor" já usado em `calcularPR` (shared) — mas opera sobre `SerieRegistrada`; helper próprio no front (sem novo tipo no shared).

## UI (`SessaoDetalhePage`)

- Estado `completo: boolean` (default `false`).
- **Header** inalterado (nome da ficha + data).
- **Resumo:** cartões de stats no topo (TEMPO se houver, SÉRIES, VOLUME) + lista de exercícios: nome · `{n} séries` · linha "Melhor: {peso} kg × {reps}" (acento). Exercício sem série válida: sem a linha "Melhor".
- **Botão "Ver versão completa"** (estilo outline acento): alterna `completo`. Quando `completo`, renderiza o bloco atual (tabelas com `LinhaSerie` editável) e o botão vira **"Ver resumo"**.
- Botão "Remover treino" (rodapé) inalterado.

## Testes

- **Unit (`resumo.test.ts`):** melhor série (maior peso; empate → mais reps; ignora aquecimento/nulos); volume e contagem; exercício sem séries válidas → `melhor=null`.
- **Build:** typecheck (3 pacotes) + bundle.
- **Manual:** abrir um treino do histórico → ver resumo; "Ver versão completa" mostra/edita as séries; treino em andamento (sem `concluidaEm`) não quebra (omite tempo).

## Riscos

- `montarConcluida` vs `montarSessao`: só o concluído tem `concluidaEm`; garantir `null` no em-andamento.
- Não alterar o comportamento de edição da versão completa (registro por `onBlur`).
