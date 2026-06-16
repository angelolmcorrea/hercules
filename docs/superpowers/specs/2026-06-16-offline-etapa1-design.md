# Offline — Etapa 1: abrir e ver/continuar sem rede — Design

> Spec fechada em 2026-06-16. Etapa 1 da fatia "funcionar offline". A Etapa 2 (iniciar um treino do zero 100% offline, com sessão criada localmente + sync) é uma fatia separada, depois.

## 1. Objetivo

Com o app já aberto alguma vez online, garantir que **offline** ele:
- **Não desloga** (confia na sessão local).
- **Abre e mostra** os últimos dados vistos: fichas, catálogo de exercícios, histórico, e a sessão de treino em andamento, com as **imagens** dos exercícios já acessadas.
- **Continua um treino já iniciado** (com sinal): registrar séries, descanso e concluir seguem funcionando e sincronizam ao voltar (as filas já fazem isso).
- Mostra um **indicador discreto** de "sem conexão".

**Não-objetivos (Etapa 2):** iniciar um treino do zero sem rede; criar/editar fichas, exercícios próprios ou perfil offline (essas escritas, offline, falham com aviso — não há fila pra elas nesta etapa).

## 2. Arquitetura: cache no Service Worker

O SW (`apps/web/src/sw.ts`, estratégia `injectManifest`) passa a fazer **runtime caching** além do precache do shell. Novas libs: `workbox-routing`, `workbox-strategies`, `workbox-expiration`.

- **API (`GET /api/*`): `NetworkFirst`**, cache `hercules-api`. Online: busca da rede e atualiza o cache. Offline: serve a última resposta. Só `GET` (escritas nunca são cacheadas). **Exceção:** `GET /api/v1/auth/check` **não** é cacheado (`NetworkOnly`) — offline ele falha de propósito, e o cliente cai no fallback de auth local (§3).
- **Imagens (`/exercicios-media/*`): `CacheFirst`**, cache `hercules-midia`, `ExpirationPlugin` (máx ~300 entradas, ~30 dias). Sob demanda — as fotos acessadas ficam offline. (Os 99 MB não são pré-baixados.)
- O precache do shell (JS/CSS/HTML/ícones) já existe e cobre o carregamento do app offline.

## 3. Auth offline

- Ao logar com sucesso (e ao `carregar()` retornar usuário), persistir `{ usuario, admin }` em `localStorage` (`hercules.auth`).
- No boot, `useAuth.carregar()` chama `checarAuth()` (`GET /auth/check`). A decisão de deslogar vs manter vira uma **função pura testável** `resolverAuth(resposta, persistido)`:
  - **Sucesso (200):** usa o usuário da resposta; atualiza o persistido.
  - **401 (sessão inválida):** desloga (limpa o persistido) — só quando o servidor respondeu 401 de fato.
  - **Erro de rede (offline / fetch falhou):** **mantém** o persistido (não desloga).
- `auth.api.checarAuth` passa a diferenciar: `ApiError` com `status === 401` → "deslogar"; qualquer outra falha (rede) → "offline". Hoje engole tudo como `null`.
- No **logout**, limpar o persistido.

## 4. Limpeza de cache por usuário (multiusuário)

O cache `hercules-api` é por URL, não por usuário. Para um usuário nunca ver dados cacheados de outro no mesmo aparelho, **limpar o cache da API ao logar e ao deslogar**: o cliente chama `caches.delete("hercules-api")` (a janela compartilha o CacheStorage com o SW) em `setLogado` e no `logout`. A mídia (`hercules-midia`) é pública (catálogo compartilhado) — não precisa limpar.

## 5. Indicador offline

Hook `useOnline()` (estado `navigator.onLine` + listeners `online`/`offline`). Componente `IndicadorOffline` renderiza uma faixa discreta fixa (rodapé, acima da BottomNav) quando offline: **"Sem conexão — suas alterações salvam sozinhas quando voltar"**. Montado uma vez no topo do app (dentro do `AuthGate`, envolvendo as rotas), aparece em qualquer tela.

## 6. Continuar treino offline

Não precisa de código novo além do cache: o `GET /sessao-ativa` e `GET /sessoes/:id` ficam no cache `hercules-api` (NetworkFirst), então ao recarregar offline a `SessaoPage` recupera a sessão; o registro de séries/descanso/conclusão já usa as filas em localStorage que sincronizam ao voltar. O descanso (fimEm persistido) também sobrevive.

## 7. Testes

- **Unit (pura):** `resolverAuth(resposta|erro, persistido)` — 200 usa o novo; 401 desloga; erro de rede mantém o persistido.
- **Build:** typecheck + build; o SW compila com as novas estratégias; bundle de produção sobe.
- **Manual (portão do Angelo):** no iPhone em **modo avião** — abrir o app (não desloga), ver fichas/exercícios/histórico, abrir um exercício já visto (imagem aparece), continuar um treino iniciado (registrar série, voltar online e confirmar sync), e ver o indicador de offline.

## 8. Riscos

- **Escritas offline fora das filas** (criar ficha, salvar perfil, criar exercício) falham offline com erro — esperado na Etapa 1; o indicador avisa que está sem conexão.
- **`NetworkFirst` + reload offline:** depende de o `GET` ter sido cacheado antes (ou seja, visto online ao menos uma vez). Primeiro acesso a uma tela 100% offline pode não ter dado — aceitável (o app foi aberto online antes).
- **Atualização do SW:** o SW novo (com runtime caching) só assume após o ciclo de update do PWA (fechar instâncias) — o gotcha recorrente do iOS.
