# Avanço automático no fim do descanso + reordenar exercícios — Design

> Spec fechada em 2026-06-18. Dois ajustes no Hércules: (1) ao terminar todas as séries de um exercício, o último descanso leva ao próximo exercício e a notificação anuncia o próximo; (2) reordenar exercícios por setas ↑↓, na ficha e na execução (refletindo na ficha), com suporte offline.

## Parte 1 — Avanço automático + notificação com o próximo exercício

Só front (`apps/web/src/routes/SessaoPage.tsx`). O backend de push já aceita título/corpo livres (`agendarDescanso(id, seg, titulo, corpo)`).

**Comportamento:**
- Ao concluir uma série, hoje inicia-se um descanso. Quando a série concluída é a **última pendente** do exercício, esse vira o "descanso de transição".
- **Notificação** (corpo):
  - Descanso normal (ainda há série no exercício): `Próxima série — {nome do exercício atual}` (como hoje).
  - Último descanso do exercício, com próximo exercício: `Próximo: {nome do exercício seguinte}`.
  - Último descanso do **último** exercício: `Última série! Bora concluir`.
- Ao **timer zerar** (fim do descanso de transição), a tela avança sozinha pro próximo exercício (`idx+1`). No último exercício, não avança.

**Implementação:**
- O estado `Descanso` ganha `avancarPara?: number | null` (índice de destino) — persistido no localStorage junto com `id`/`fimEm`.
- `iniciarDescanso(seg, nome, avancarPara)` passa a receber o destino e monta o corpo da notificação conforme as regras acima.
- Nos dois pontos que iniciam descanso (botão de concluir série no `SerieRow` via `onConcluir`, e o botão "Iniciar"), calcular: depois de marcar a série, se **todas** as séries do exercício ficam feitas → `avancarPara = idx+1 < total ? idx+1 : null` e é "último descanso"; senão `avancarPara = null` (descanso normal).
- `fimDescanso()` (chamado pelo `onFim` do `TimerDescanso` quando zera, e pelo "pular"): se `avancarPara != null`, `setIdx(avancarPara)` antes de limpar. (Verificar que `TimerDescanso.onFim` dispara ao zerar; se hoje só dispara no "pular", ligar o disparo ao fim do tempo.)
- "Todas feitas" usa o mesmo critério já existente (`feitas[s.id] ?? s.concluida`) sobre `ex.series`.

## Parte 2 — Reordenar exercícios (setas ↑↓): ficha + execução

Exercícios da sessão sempre têm `rotinaExercicioId` (séries avulsas são adicionadas a um exercício existente; não há bloco de exercício sem vínculo). A reordenação usa a lista de `rotinaExercicioId` na nova ordem.

### 2.1 Backend — ficha (`db/rotinas.ts` + rota)

`reordenar(usuarioId, rotinaId, ordem: string[])`: numa transação, valida que a rotina é do usuário e que `ordem` contém exatamente os vínculos da rotina; reescreve `posicao = índice` (0..N) por `id`.

Rota `PATCH /api/v1/rotinas/:id/ordem` body `{ ordem: string[] }` → 204; 404 se a rotina não é do usuário; 400 se `ordem` não bate com os vínculos atuais.

### 2.2 Backend — execução (`db/sessoes.ts` + rota)

`reordenarSessao(usuarioId, sessaoId, ordem: string[])`: numa transação, valida sessão `em_andamento` do usuário; para cada `rotinaExercicioId` em `ordem`, faz `UPDATE series_registradas SET posicao_ex = índice WHERE sessao_id = $ AND rotina_exercicio_id = $`; e **sincroniza a ficha** — `UPDATE rotina_exercicios SET posicao = índice` para cada vínculo (decisão: reordenar no treino reflete na ficha). Ownership herdado.

Rota `PATCH /api/v1/sessoes/:id/ordem` body `{ ordem: string[] }` → devolve a `SessaoExecucao` atualizada (como add/remover série). 404 se sessão inválida.

### 2.3 Front — ficha (`RotinaEditorPage`)

- Cada `LinhaExercicio` ganha setas **↑ / ↓** (desabilitadas no topo/fundo) que movem o exercício na lista.
- Mover chama `reordenarRotina(rotinaId, novaOrdem)` (nova ordem dos `ve.id`) e invalida a query da rotina.
- Estado otimista simples: reordena a lista local antes da resposta.

### 2.4 Front — execução (`SessaoPage`) + offline

- Controle de **reordenar** (setas ↑/↓ "mover exercício") **separado** das setas de navegação do topo (que só trocam o `idx` exibido). Posição: junto ao nome do exercício, rotulado (ex.: "mover").
- Mover o exercício atual:
  1. Reordena o cache `["sessao", id]` e a sessão local (função pura `reordenarExerciciosNaSessao(sessao, novaOrdem)` em `sessao-local.ts`).
  2. `idx` acompanha o exercício movido (continua mostrando o mesmo exercício na nova posição).
  3. Enfileira na fila offline.
- **Fila** (`fila-salvamento.ts`): novo campo `ordem: string[] | null` (só a ordem mais recente importa — sobrescreve). `enfileirarOrdem(ordem)` salva. Flush: **criar → novasSeries → remoções → ordem → patches → concluir** (a ordem depende dos blocos existirem; independe dos valores das séries).
- `useFilaSalvamento` ganha o passo `ordem` chamando `reordenarSessao(id, ordem)`; em erro fatal, mesmo tratamento dos outros (`return` no caminho de erro).
- API front: `reordenarSessao(id, ordem)` → `PATCH /sessoes/:id/ordem`; `reordenarRotina(id, ordem)` → `PATCH /rotinas/:id/ordem`.

## Testes

- **Smoke (api):**
  - `PATCH /rotinas/:id/ordem` reescreve `posicao`; ler de volta na nova ordem; 400 com `ordem` incompleta; 404 de outro usuário.
  - `PATCH /sessoes/:id/ordem` reescreve `posicao_ex` (sessão volta na nova ordem) **e** sincroniza `posicao` da ficha; idempotente o suficiente (reenviar a mesma ordem não quebra).
- **Unit (puro):** `reordenarExerciciosNaSessao` (front) — move o bloco certo, mantém séries; `enfileirarOrdem`/flush ordering na fila (`ordem` após remoções, antes de concluir).
- **Build:** typecheck 3 pacotes + bundle. `smoke:sessao`/`smoke:rotinas` seguem verdes.
- **Manual:** terminar todas as séries → descanso anuncia o próximo e a tela avança ao zerar; reordenar na ficha (salva) e no treino (reflete na ficha); reordenar offline e ver sincronizar.

## Riscos / atenção

- **`TimerDescanso.onFim`:** confirmar que dispara ao zerar (não só no "pular"); o avanço depende disso.
- **`idx` ao reordenar na execução:** recalcular pra continuar no mesmo exercício (evita "pular" de exercício ao mover).
- **Ordem no flush:** `ordem` precisa rodar depois de `novasSeries`/`remocoes` (blocos definidos) e antes de `concluir`.
- **Validação da `ordem`:** rejeitar listas que não batem com os vínculos atuais (evita posições órfãs).
- **Sincronização treino→ficha:** consistente com a decisão de add/remover série (2026-06-17); a ficha aprende a nova ordem.
- **Cache PWA:** gotcha de sempre — fechar instâncias pro SW novo.
