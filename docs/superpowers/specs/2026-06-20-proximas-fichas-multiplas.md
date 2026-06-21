# Próxima ficha: exibir múltiplos treinos do mesmo dia — Design

> Spec fechada em 2026-06-20. Evolui a fatia B de [[2026-06-16-fichas-dias-e-proxima]]: a home passa a mostrar **todas** as fichas marcadas pra hoje, não só a primeira. Mudança puramente de apresentação — sem backend, modelo de dados ou `shared`.

## 1. Objetivo

Hoje a home mostra como "próxima ficha" **uma só** ficha (`deHoje[0]`, a primeira por posição entre as marcadas pra hoje). Quando há 2+ fichas marcadas pro mesmo dia, as demais ficam invisíveis na home. Esta mudança faz a home exibir **um card "PRÓXIMA FICHA" por ficha de hoje**, em ordem de posição.

Comportamento sem ficha pra hoje permanece igual: um único card, vindo da rotação (seguinte ao último treino) ou do fallback (primeira ficha).

## 2. Arquivos tocados

- `apps/web/src/lib/proxima-ficha.ts` — lógica pura.
- `apps/web/src/routes/FichasPage.tsx` — render.
- `apps/web/scripts/test-proxima-ficha.ts` — testes.

Não toca backend, migration, nem `packages/shared`.

## 3. Lógica pura: `proximasFichas`

Renomeia `proximaFicha` → `proximasFichas`; retorno `T | null` → `T[]`. Mesmas regras de antes, na mesma ordem; só o retorno muda:

```ts
export function proximasFichas<T extends { id: string; posicao: number; diasSemana: number[] }>(
  rotinas: T[],
  sessoesConcluidas: { rotinaId: string | null; concluidaEm: string }[],
  hoje: number, // 0-6
): T[];
```

Regras:
1. `ordenadas = rotinas` por `posicao` (estável). Se vazio → `[]`.
2. `deHoje = ordenadas.filter(r => r.diasSemana.includes(hoje))`. Se houver → retorna **`deHoje`** (todas, já em ordem de posição). **(antes: `deHoje[0]`)**
3. Senão, `ultima = sessoesConcluidas[0]`. Se tem `rotinaId` no índice `i` de `ordenadas` → retorna `[ordenadas[(i + 1) % ordenadas.length]]`.
4. Fallback → `[ordenadas[0]]`.

O primeiro elemento do array é sempre o que a função retornava antes, então os casos de rotação/fallback têm a mesma semântica. `rotulosDias` fica intacta.

## 4. Render: `FichasPage.tsx`

- `const proximas = proximasFichas(rotinas ?? [], concluidas ?? [], new Date().getDay());`
- Botão "Iniciar Treino" (topo): `disabled={proximas.length === 0}`, abre `proximas[0]` (a primeira por posição).
- Seção dos cards: condição `proximas.length > 0 && !ativa` (mantém o esconde-quando-há-sessão-ativa). Vira `<section>` com `flex flex-col gap-2` que mapeia sobre `proximas`; cada item é o mesmo `<Link>` do card atual (label "PROXIMA FICHA", número `posicao+1`, nome, dias via `rotulosDias`), com `key={p.id}`.

Com 1 ficha o visual fica idêntico ao atual. Com 2+, os cards empilham com o label "PROXIMA FICHA" repetido (decisão consciente; ver §6).

## 5. Testes

`apps/web/scripts/test-proxima-ficha.ts`:
- Adapta os casos existentes: `proximaFicha(...)?.id` → `proximasFichas(...)[0]?.id`.
- Troca "várias no mesmo dia → primeira por posição" por **"várias no mesmo dia → todas em ordem de posição"**: `deepEqual(proximasFichas([X, B], [], 3).map(f => f.id), ["b", "x"])`.
- Add: **"dia sem fichas → array de 1 (rotação)"** (`length === 1`).
- `rotulosDias` igual.

Verificação: `tsx scripts/test-proxima-ficha.ts` (todos OK) + typecheck (api+web) + build do web. Deploy: só rebuild do front (fluxo `corepack pnpm` do RUNBOOK); validação visual no device fica com o Angelo.

## 6. Fora de escopo

- Numeração da lista "SUAS FICHAS" segue `i+1` (não muda).
- Não trata "já treinei essa ficha hoje" (segue o v1 simples da spec de 2026-06-16).
- Label "PROXIMA FICHA" repetido nos cards: se na validação no device ficar ruim com 2+, troca-se por um header único depois — não agora.
