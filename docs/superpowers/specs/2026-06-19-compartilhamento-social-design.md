# Compartilhamento social (Stories) — Design

> Spec fechada em 2026-06-19. Entrega B. Gera uma arte 1080×1920 (formato Stories) do treino, da corrida ou do dia inteiro, e abre o compartilhamento nativo. Depende do cálculo de resumo da Entrega A (`features/historico/resumo.ts`) pra os stats por treino.

## Objetivo

- **Botão "Compartilhar"** no fim do treino (modal de resumo da `SessaoPage`) e no detalhe/fim da corrida (`CorridaDetalhePage`).
- **No histórico**, no sheet de um dia: botão **"Compartilhar o dia"** que junta todos os treinos + corridas daquele dia numa só arte.
- Cada arte segue a identidade do Hércules (fundo `#0a0a0a`, acento `#c2f53b`, fonte **Anton**), no estilo minimalista aprovado nos mockups.

## Abordagem técnica

- **Dependência nova (front):** `html-to-image` (captura um nó DOM em PNG).
- **Render off-screen:** a arte é um componente React renderizado em **tamanho real (1080×1920)** num container fixo fora da viewport (`position:fixed; left:-10000px; top:0`). Não usar `transform:scale` no nó capturado (distorce a captura).
- **Captura (`lib/share.ts`):**
  - `await document.fonts.ready` (garante Anton carregada) + um `requestAnimationFrame` (layout estável).
  - `htmlToImage.toBlob(node, { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: "#0a0a0a" })`.
  - `const file = new File([blob], nome, { type: "image/png" })`.
- **Compartilhar:** se `navigator.canShare?.({ files: [file] })` → `navigator.share({ files: [file], title })`. Senão, **fallback**: object URL + `<a download>` (baixa a imagem).
- **Fluxo de UI:** clicar "Compartilhar" gera a imagem e abre um **modal de preview** com `<img src={objectURL}>` (escalado por CSS) + botões "Compartilhar nos stories" (Web Share) e "Baixar" e "Fechar". O preview evita surpresa e funciona mesmo onde o Web Share não existe (desktop).

## Estrutura (`apps/web/src/features/share/`)

- `lib/share.ts` — `gerarPng(node)`, `compartilharPng(file, title)`, `baixarPng(file)`.
- `ArteBase.tsx` — wrapper 1080×1920 com a identidade (fundo, glow, marca "HÉRCULES", rodapé "hércules · app de treino"). Recebe `children`.
- `ArteTreino.tsx` — minimalista (estilo 2): título "Treino concluído", nome da ficha, data, e os 3 stats (tempo, séries, volume) em linhas. Props: `{ rotinaNome, dataISO, duracaoSeg, series, volumeKg }`.
- `ArteCorrida.tsx` — título "Corrida", data, stats (distância, tempo, pace) + `SilhuetaTrajeto`. Props: `{ dataISO, distanciaM, duracaoSeg, paceSegKm, pontos }`.
- `ArteDia.tsx` — título "Treino do dia" + data; um bloco por atividade: treino (nome · séries · volume) e corrida (distância · tempo · pace). Props: `{ dataISO, treinos: {nome,series,volumeKg}[], corridas: {distanciaM,duracaoSeg,paceSegKm}[] }`.
- `SilhuetaTrajeto.tsx` — SVG `polyline` dos pontos. Normaliza para o viewBox: projeta `x = lng`, `y = -lat`, corrige a escala de longitude por `cos(latMédia)` (proporção real), enquadra no bounding box com margem, traço acento `#c2f53b` arredondado. Sem mapa base.
- `CompartilharModal.tsx` — orquestra: renderiza a arte off-screen via ref, gera o PNG, mostra o preview + ações. Reusado pelas 3 telas.

## Pontos de entrada

- **Fim do treino** (`SessaoPage`, modal de resumo): botão "Compartilhar" abre o `CompartilharModal` com `ArteTreino` (dados do `ResumoTreino` + `sessao.rotinaNome` + data de agora).
- **Corrida** (`CorridaDetalhePage`): botão "Compartilhar" com `ArteCorrida` (dados da corrida + `pontos`).
- **Dia** (`HistoricoPage`, sheet do dia): botão "Compartilhar o dia". Junta `treinosDoDia` + `corridasDoDia`. Para os stats de cada treino, busca o detalhe (`buscarSessao`) e calcula via `resumo.ts` (volume/séries) — poucas chamadas (treinos do dia). Monta `ArteDia`.

## Stats por treino (reuso da Entrega A)

`features/historico/resumo.ts` (Entrega A) fornece `volume`/`series` a partir de `ExercicioSessao[]`. O share do dia reusa essas funções. O share no fim do treino usa o `ResumoTreino` que já vem do `concluir`.

## Testes

- **Unit (`silhueta.test.ts`):** projeção/normalização dos pontos — bounding box correto, fator `cos(lat)` aplicado, lista vazia → sem path; 1 ponto → sem linha.
- **Build:** typecheck (3 pacotes) + bundle (conferir o peso do `html-to-image` no chunk; lazy-load das artes/modal se pesar).
- **Manual (device):** concluir treino → Compartilhar → preview correto → Web Share abre (Instagram Stories disponível); corrida com trajeto → silhueta fiel; dia com 1 treino + 1 corrida → arte combinada; fallback de download no desktop.

## Riscos / atenção

- **Fontes na captura:** sem `document.fonts.ready` a Anton sai como fallback — sempre aguardar.
- **`html-to-image` + iOS:** a primeira captura às vezes sai em branco (cache de imagens) — fazer **duas passadas** (gerar, descartar, gerar de novo) é a mitigação conhecida; aplicar se aparecer.
- **Web Share de arquivos:** iOS 15+/Android Chrome suportam; desktop normalmente não — por isso o fallback de download.
- **Peso do bundle:** `html-to-image` + as artes — lazy-load do `CompartilharModal` (e ele importa as artes) pra não entrar no chunk inicial.
- **Silhueta com poucos pontos / corrida sem GPS:** se `pontos.length < 2`, omitir a silhueta (só os números).
- **Privacidade:** a silhueta revela o trajeto (início = casa). É o comportamento esperado de apps de corrida; sem ofuscação no v1 (anotar como possível ajuste futuro).
