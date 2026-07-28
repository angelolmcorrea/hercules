# Confirmação para encerrar treino (botão do rodapé) — Design

> Spec fechada em 2026-07-27.

## Objetivo

O botão fixo "Concluir treino" no rodapé de `SessaoPage` (linha ~461) hoje chama `fila.enfileirarConcluir(id)` direto ao clicar, sem nenhuma confirmação — mesmo com o treino pela metade. Adicionar uma confirmação antes de encerrar.

Fora de escopo: o modal automático "Terminou o treino?" (`sugerirConcluir`), que já é sua própria confirmação e dispara quando todas as séries ficam marcadas — não muda. O botão "Descartar" também não muda.

## Comportamento

- Novo estado `confirmarEncerrar` (boolean) em `SessaoPage`.
- O botão do rodapé passa a fazer `onClick={() => setConfirmarEncerrar(true)}` em vez de chamar `fila.enfileirarConcluir` direto.
- Novo modal, mesmo padrão visual do `sugerirConcluir` (`fixed inset-0 bg-black/80` + cartão `rounded-3xl bg-neutral-900`):
  - Texto fixo: "Encerrar o treino?"
  - Se houver séries pendentes, uma linha extra: "Faltam N séries." — contagem via `sessao.exercicios.flatMap(e => e.series).filter(s => !(feitas[s.id] ?? s.concluida)).length` (mesma lógica de checagem usada em `descansarApos`). Se `N === 0`, a linha não aparece.
  - Botão "Encerrar treino" (`btnPrimario`): fecha o modal (`setConfirmarEncerrar(false)`) e chama `fila.enfileirarConcluir(id)`.
  - Botão "Continuar treinando": só fecha o modal.

## Casos de borda

- Clicar no rodapé com o modal `sugerirConcluir` já aberto não deve acontecer na prática (o rodapé fica atrás do overlay `z-40`), mas por segurança os dois modais são mutuamente exclusivos por estado próprio — não há necessidade de lógica extra, já que `sugerirConcluir` cobre a tela inteira quando ativo.
- Treino 100% completo: modal de confirmação abre sem a linha de "faltam N séries" (N=0 não mostra).

## Testes

- **Manual:** iniciar treino, clicar "Concluir treino" no rodapé sem marcar nenhuma série → modal mostra "Faltam N séries" com N = total; "Continuar treinando" fecha sem encerrar; "Encerrar treino" chama `enfileirarConcluir` e segue pro resumo. Repetir com todas as séries marcadas → modal abre sem a linha de contagem.

## Riscos

Nenhum — mudança isolada de UI em um componente, sem tocar em API, fila de salvamento ou dados persistidos.
