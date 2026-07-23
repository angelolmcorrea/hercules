# Aplicar reps/peso à próximas séries — sessão em andamento — Design

> Spec fechada em 2026-07-23. Estende pra sessão ao vivo (`SessaoPage`) o que já existe no editor de ficha (`RotinaEditorPage`, commit `f24467a`, 2026-07-20): editar reps ou peso de uma série mostra a opção "Aplicar para as próximas séries", que copia o(s) campo(s) editado(s) pras séries seguintes do mesmo exercício.

## Objetivo

Durante o treino (`SessaoPage`), ao editar reps ou peso de uma série, mostrar um botão **"Aplicar para as próximas séries"** que copia o(s) campo(s) editado(s) para todas as séries abaixo daquele exercício, na sessão em andamento — **inclusive séries já marcadas como ✓** (decisão: sobrescreve igual ao editor de ficha, sem tratamento especial pra concluídas). RPE e o estado ✓ das séries abaixo não são tocados.

## Por que não dá pra só copiar o padrão do editor

No editor (`LinhaExercicio`), `series` é estado local do componente — nada é persistido até "Salvar". Em `SessaoPage`, cada `SerieRow` guarda reps/peso/rpe no **próprio** `useState` (não acessível pelo pai) e salva individualmente `onBlur` via `enfileirarSerieComCache`. Pra "aplicar pra baixo" funcionar, o pai precisa: (1) saber o valor atual editado, e (2) conseguir persistir os campos aplicados nas séries afetadas — nenhum dos dois é possível com o estado hoje isolado em cada linha.

## Arquitetura

- **`SerieRow` vira controlado:** reps/peso/rpe deixam de ser `useState` interno; passam a vir como props (`valorReps`, `valorPeso`, `valorRpe`) com `onChange(campo, valor)` subindo pro pai. `aquecimento` continua local (é um toggle imediato, não participa da edição rastreada).
- **`SessaoPage` passa a guardar** o texto de reps/peso/rpe por série (`Record<string, { reps: string; peso: string; rpe: string }>`), inicializado a partir de `ex.series` e sincronizado nas mesmas trocas que hoje já disparam re-render (troca de exercício, add/remove série, patch aplicado). Blur continua dirigindo `enfileirarSerieComCache` exatamente como hoje — nenhuma mudança no timing de salvamento individual.
- **Rastreio de edição:** `const [edicao, setEdicao] = useState<{ i: number; reps: boolean; peso: boolean } | null>(null)`, atualizado em todo `onChange` de reps/peso (mesma forma que `LinhaExercicio.setSerie` já faz). Reseta em: troca de exercício (`idx` muda), adicionar série, remover série, e depois de aplicar.
- **Aplicar:** reaproveita `aplicarCampoAbaixo`/`aplicarCamposAbaixo` de `apps/web/src/features/rotinas/series-edit.ts` (puras, já testadas) sobre o array de séries do exercício atual, restrito a `campos = [edicao.reps && "reps", edicao.peso && "peso"].filter(Boolean)`. Pra cada série afetada (índice > `edicao.i`), além de atualizar o texto local:
  - atualiza o cache da query (`aplicarPatchSerie`) e a sessão local offline (`aplicarPatchSerieLocal`) — mesmo par de funções já usado em `enfileirarSerieComCache`;
  - enfileira o patch (`fila.enfileirarSerie`) pra cada uma, com só os campos aplicados.

## UI

Botão igual ao do editor (mesmo texto, mesmo ícone de seta pra baixo), posicionado abaixo da tabela de séries do exercício atual. Aparece quando `edicao != null && edicao.i < ex.series.length - 1 && (edicao.reps || edicao.peso)`. Some ao: aplicar, trocar de exercício, adicionar série, remover série.

## Casos de borda

- Série editada é a última do exercício → botão não aparece (nada abaixo).
- Séries abaixo já concluídas (✓) → reps/peso são sobrescritos, mas o estado `concluida` (✓) e o RPE delas não mudam.
- Reordenar exercícios não interfere — a edição rastreada é sempre relativa ao exercício atualmente aberto (`idx`).
- Funciona offline: aplicar enfileira os patches na fila existente (`useFilaSalvamento`), mesmo caminho que já trata reconexão.

## Testes

- **Unit:** reaproveita os testes existentes de `aplicarCampoAbaixo`/`aplicarCamposAbaixo` (lógica pura já coberta em `series-edit.test.ts`, sem duplicar).
- **Novo (`SessaoPage` ou helper extraído):** aplicar reps/peso na sessão gera um patch enfileirado por série afetada, com só os campos tocados; série acima do índice editado não é tocada; RPE e `concluida` das séries abaixo permanecem intactos.
- **Manual:** iniciar treino de uma ficha com 3+ séries no mesmo exercício, editar peso da 1ª, aplicar pra baixo, confirmar que 2ª e 3ª (mesmo já concluída) mudam de valor e ficam na fila/salvam; trocar de exercício e voltar confirma que o botão sumiu e não reaparece sozinho.

## Riscos

- Elevar reps/peso/rpe pra estado do pai pode introduzir re-renders extras na tabela inteira a cada tecla digitada (antes, só a própria `SerieRow` re-renderizava). Se notar lag em telas com muitos exercícios/séries, memoizar `SerieRow` (`React.memo`) resolve sem mudar a arquitetura.
- Overwrite de série já concluída é intencional (decisão do Angelo), mas é uma sobrescrita silenciosa de um valor real registrado — vale confirmar visualmente que não é senão surpresa em uso real.
