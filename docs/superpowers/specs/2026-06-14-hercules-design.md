# Hércules — Design v1

> Spec de design fechada na sessão de 2026-06-14 (brainstorming). Produto do cliente interno **Projetos Particulares**. App pessoal de treino do Angelo.
> Quando o código existir, a spec/plano técnico migram pra `codigo/docs/superpowers/` (padrão Berim); este arquivo é a fonte do design v1.

## 1. Visão e contexto

App pessoal pra o Angelo acompanhar treino de academia e corrida, com três desejos centrais:

1. Registrar treinos de academia (rotinas, séries, carga, reps).
2. Acompanhar corridas com GPS (trajeto, distância, pace).
3. Ver/ser avisado do tempo de descanso entre séries **com a tela do iPhone bloqueada**.
4. (Adicionado na sessão) Aba **Evolução** com progressão de carga ao longo do tempo.

**Restrições reais que moldaram tudo:**

- **Uso 100% pessoal**, só no iPhone do Angelo. Sem contas de outros usuários, sem App Store pública, sem login.
- **Dev no Windows, só com o iPhone.** Sem Mac, sem conta Apple Developer paga, sem build na nuvem (decisão da sessão).

## 2. Plataforma e stack

### Decisão: PWA primeiro (fase 1), nativo depois (fase 2)

O requisito da tela bloqueada e o GPS em background são, no iOS, território **nativo** — PWA não declara background modes nem mostra Live Activity. Mesmo assim, optou-se por **começar como PWA** (barato, rápido, na stack que o Angelo já domina no Berim), aceitando o rebaixamento consciente de duas features, e deixar o nativo pra uma fase 2 se valer a pena.

**O que o PWA no iPhone entrega de fato no v1:**

| Feature | Entrega no PWA |
|---|---|
| Log de treino (rotinas, séries, carga, reps, RPE) | Completo |
| Cronômetro de descanso com app aberto | Completo (contador na tela + som/vibração) |
| Aviso de fim de descanso com tela bloqueada | **Aviso** (banner+som) via Web Push + backend. **Não** é contador vivo. |
| Corrida com GPS | **Limitada:** só com tela acesa (Screen Wake Lock) e app na frente. Celular no bolso/tela apagada não rastreia. |
| Evolução / progressão de carga | Completo |

**Rebaixamentos conscientes (viram fase 2 nativa):** contador *vivo* na tela bloqueada (Live Activity) e corrida com celular no bolso (background location).

### Stack

- **Front:** React + Vite + TypeScript (React Router + React Query + Zustand + Tailwind, como o Berim), configurado como **PWA instalável** via **vite-plugin-pwa**. Gráficos com **Recharts**.
- **Back:** **Node + Fastify + Postgres**, acesso via **`pg` + `node-pg-migrate`** (migrations SQL — **não** Prisma; alinhado ao Berim). Roda na **VM** já existente.
- **Monorepo:** pnpm workspaces (Node 24) com `apps/api`, `apps/web` e `packages/shared` (lógica de domínio compartilhada), espelhando o Berim.
- **Push:** Web Push (protocolo padrão + VAPID).
- **Armazenamento no device:** **IndexedDB** (offline-first; fonte da verdade local) + fila de mutações que sincroniza com o backend.

### Caminho pra fase 2 (nativo), barato agora

Pra a migração futura pra **Expo (React Native)** doer menos, no v1 a **lógica de domínio fica separada da UI**: contador, fila de sync, cálculos de evolução (Epley etc.) e de corrida (haversine, pace) ficam em módulos TS puros, sem depender do React-web. Na fase 2, a UI é reescrita em RN, mas **backend (Fastify + Postgres + Web Push) e a lógica de domínio são reaproveitados** — só a Live Activity é código novo em Swift.

## 3. Escopo v1

1. **Rotinas de treino** — o Angelo monta rotinas (ex: "Treino A — Peito/Tríceps") com lista ordenada de exercícios (do catálogo **ou exercícios próprios** que ele cadastra); ficam salvas; edita quando quiser.
2. **Sessão de treino** — inicia a rotina do dia, registra carga/reps/RPE por série, com dica da "última vez" (o que fez no mesmo exercício antes). Pode marcar série como aquecimento e adicionar exercício avulso no meio.
3. **Cronômetro de descanso** — ao concluir a série, dispara o descanso: contador vivo (app aberto) + aviso na tela bloqueada via Web Push.
4. **Corrida com GPS** — tela ao vivo (distância, tempo, pace, trajeto) com Wake Lock segurando a tela acesa. Salva a corrida com stats + trajeto.
5. **Histórico** — lista de treinos e corridas passados.
6. **Evolução** — progressão de carga por exercício (gráficos), PRs.

### Não-objetivos do v1 (YAGNI)

- Contador **vivo** na tela bloqueada (Live Activity) → fase 2 nativa.
- Corrida com **celular no bolso / tela apagada** (background location) → fase 2 nativa.
- Multiusuário, login, contas.
- Esteira/indoor (entrada manual de distância).
- Sugestão de carga por IA, periodização automática.
- Apple Health / Strava / Apple Watch / social.

## 4. Modelo de dados

**Catálogo (o que o Angelo define):**

- **Exercise** — `id (ULID ou id do free-exercise-db), nome, grupo_muscular?, descricao?, demo_imagens[] (urls), thumb_url?, descanso_padrao_seg, origem ('catalogo' | 'proprio'), deleted_at?`. Catálogo pessoal, semeado do free-exercise-db (ver §6) **+ exercícios próprios** criados pelo Angelo (id ULID, mídia opcional; sem foto → placeholder). `origem` distingue os dois.
- **Routine** — `id, nome, posicao, created_at, updated_at, deleted_at?`.
- **RoutineExercise** — `id, routine_id, exercise_id, posicao, series_alvo?, reps_alvo?, descanso_seg?`. `descanso_seg` sobrescreve o padrão do exercício.

**Realizado (o que registra no dia):**

- **WorkoutSession** — `id, routine_id?, rotina_nome_snapshot, started_at, finished_at?, notas?`. `routine_id` opcional (permite avulso); nome em snapshot pra história não quebrar.
- **SessionExercise** — `id, session_id, exercise_id, exercise_nome_snapshot, posicao, avulso(bool)`.
- **SetEntry** — `id, session_exercise_id, numero_serie, carga_kg, reps, rpe?, concluida(bool), aquecimento(bool), concluida_em?`. `aquecimento` exclui a série de PR/Evolução. `rpe` 6–10 em passos de 0.5.

**Corrida:**

- **Run** — `id, started_at, finished_at, duracao_seg, distancia_m, pace_medio, notas?`.
- **RunPoint** — `id, run_id, lat, lng, t, elevacao?`. Trajeto; comprimir via encoded polyline se pesar.

**Push:**

- **PushSubscription** — `id, endpoint, p256dh, auth, created_at`.
- **ScheduledPush** — `id, due_at, payload, enviado(bool), session_id?`.

**Decisões de modelo:**

1. **IDs gerados no cliente (ULID)** — offline-first sem remapeamento de id no sync. (Exceção: exercícios do catálogo herdam o id do free-exercise-db.)
2. **Snapshots de nome + soft-delete (`deleted_at`)** — histórico nunca quebra ao renomear/apagar rotina ou exercício; Evolução agrupa por `exercise_id`.
3. **Flag `aquecimento`** — não polui recordes nem gráfico.

A **Evolução** é uma consulta: `SetEntry` (sem aquecimento) → agrupa por `exercise_id` → por sessão calcula carga máx, 1RM estimado (Epley `carga × (1 + reps/30)`) e volume (`Σ carga × reps`) → ordena por data. RPE enriquece (mesma carga com RPE menor = progresso).

## 5. Fluxos críticos

### 5.1 Descanso + aviso na tela bloqueada

**Pré-requisito (uma vez):** PWA **instalado na tela inicial** + **permissão de notificação** concedida (exigência do iOS pra Web Push). Sem isso, cai no modo "só contador foreground" e avisa o usuário.

**A cada série concluída:**
1. Toca "concluir série" (app na frente).
2. Cliente inicia o **contador local** (descanso = override da rotina ?? padrão do exercício); UI com `+15s / −15s / pular`.
3. Em paralelo, `POST /rest/schedule { due_at, texto }` → backend grava `ScheduledPush`.
4. Usuário bloqueia a tela.
5. Worker do backend varre `ScheduledPush` vencidos e não enviados a cada ~1-2s → dispara o Web Push → marca enviado.

**Tratamento de falhas:**
- App em foreground até o fim → contador local apita; cliente cancela o push (`/rest/cancel`) pra não duplicar.
- Pulou/ajustou o descanso → cliente atualiza/cancela o `ScheduledPush`.
- Backend reiniciou no meio → agendamento está no Postgres (durável); worker retoma e o push dispara. (Por isso é tabela, não `setTimeout` em memória.)
- Sem rede ao concluir a série → contador local funciona; não dá pra agendar push; avisa "sem rede: aviso bloqueado indisponível neste descanso".
- APNs atrasa 1-2s eventuais → tolerável pra descanso de 60-180s.

### 5.2 Corrida com GPS + Wake Lock

**Iniciar:** toca "iniciar corrida" → `wakeLock.request('screen')` (tela não apaga) → permissão de localização → `watchPosition` (alta precisão). A cada ponto: distância incremental (haversine), tempo/pace, grava `RunPoint` no IndexedDB, desenha stats + trajeto.

**Tratamento:**
- Bloqueou a tela na mão / trocou de app → iOS solta o wake lock e suspende o `watchPosition`; fica um **buraco** no trajeto. Ao voltar (`visibilitychange`), re-adquire o wake lock e detecta o gap (não desenha linha reta falsa). É a limitação aceita do PWA.
- Ponto impreciso → descarta acima de um limite de `accuracy`; ignora micro-jitter parado.
- Esteira/indoor → fora do v1.
- Bateria → aviso discreto na tela de corrida.

**Encerrar:** para `watchPosition`, solta o wake lock, salva `Run` + `RunPoint`s local, enfileira sync.

### 5.3 Sync offline-first

Toda escrita vai primeiro pro **IndexedDB** + uma **fila de mutações**. Com rede, a fila escoa pro backend, que faz upsert por `id` (ULID do cliente), last-write-wins por `updated_at`. Um aparelho só → sem conflito real. Backend = backup; ao reinstalar, o app puxa o histórico de volta.

## 6. Base de exercícios (reuso do Berim / free-exercise-db)

O catálogo do v1 é **semeado a partir da base do Berim**, que é o **free-exercise-db** (dataset de domínio público / Unlicense) — confirmado na migration do Berim (`20260610150000_exercicios_demo_imagens.sql`: *"Seed do free-exercise-db (domínio público)"*) e pelo Angelo (o cliente Berim ainda não enviou vídeo nenhum; tudo que está lá é domínio público). **Sem problema de IP / mistura de contexto.**

**Fontes (locais, presentes):**
- Seed texto (876 exercícios, PT): `C:\Cerberus\repos\berim-app\apps\api\seeds\exercicios.seed.json` — campos `id, nome, descricao, demoImagens[], thumbUrl`.
- Mídia (par de fotos início/fim por exercício): `C:\Cerberus\data\berim\exercicios-media\<id>\{0,1}.jpg`.

**Plano de cópia (fase de execução):** copiar o seed JSON pro seed do Hércules e a pasta de mídia pro volume `exercicios-media/` do Hércules. A "demonstração" é o par de fotos alternado no front (não vídeo). `grupo_muscular` pode ser enriquecido a partir dos metadados do free-exercise-db (mesmos `id`s), se útil pra filtro.

## 7. Testes

- **Backend (TDD, como no Berim):** integração nos endpoints (rotinas CRUD, upsert de sync, `/rest/schedule` e `/rest/cancel`) e no **worker de push** (mock do envio: vencido é enviado e marcado; cancelar funciona; reiniciar retoma pendentes).
- **Funções puras (unit):** Epley/carga máx/volume (Evolução); haversine/pace (corrida).
- **Frontend:** lógica do contador, da fila de sync e do comportamento offline (IndexedDB mockado), wake lock.
- **Validação manual no aparelho (não automatizável, portão do Angelo):** push chegando na tela bloqueada, wake lock segurando a tela, precisão do GPS numa corrida real. Sem ilusão de "100% testado".

## 8. Fases de construção (alto nível)

Detalhe fino sai no plano de implementação (writing-plans). Slices propostos:

- **Fatia 0 — Esqueleto:** monorepo (PWA instalável + API Fastify + Postgres + Prisma), deploy na VM, PWA instala na tela inicial, permissão + subscribe de push (sem lógica).
- **Fatia 1 — Catálogo:** importar seed + mídia do free-exercise-db; busca/listagem de exercícios com demonstração.
- **Fatia 2 — Rotinas + exercícios próprios:** CRUD de rotinas (montar/editar/reordenar, séries/reps alvo, descanso) + cadastro de exercício próprio (nome, grupo muscular, descanso padrão, foto opcional).
- **Fatia 3 — Sessão de treino:** iniciar rotina, registrar séries (carga/reps/RPE/aquecimento), "última vez", avulso, concluir. Offline-first + fila de sync.
- **Fatia 4 — Descanso + Web Push:** contador foreground + agendamento + worker + cancel/dedupe.
- **Fatia 5 — Corrida GPS:** tela ao vivo (wake lock, watchPosition), salvar corrida + trajeto, histórico.
- **Fatia 6 — Evolução:** gráficos de progressão (carga máx, 1RM, volume), PRs por exercício.
- **Fatia 7 — Histórico + polish PWA.**

## 9. Decisões registradas

- **Plataforma:** PWA primeiro; nativo (Expo + Live Activity) é fase 2. Motivo: dev no Windows só com iPhone, sem Mac/conta Apple paga; PWA é barato e na stack do Angelo.
- **Backend:** Node + Fastify + Postgres (`pg` + `node-pg-migrate`, migrations SQL) na VM; monorepo pnpm com `apps/api`, `apps/web`, `packages/shared`. Testes via smoke scripts (tsx) pra integração + `node:test` pras funções puras, como no Berim.
- **Corrida v1:** Wake Lock (tela acesa), foreground only. Background location é fase 2.
- **Descanso bloqueado v1:** aviso via Web Push (não contador vivo).
- **Catálogo:** semeado do free-exercise-db (domínio público) via base do Berim. **Exercícios próprios entram no v1** (campo `origem`, id ULID, mídia opcional).
- **Local do código:** `C:\Cerberus\repos\hercules` (fora do vault, mesmo padrão do `berim-app`; evita `node_modules`/`.git` dentro do Obsidian). O vault `04_HERCULES/` guarda os docs e linka. Spec/plano técnico migram pra `repos/hercules/docs/superpowers/` quando o repo existir.
- **Métrica de evolução:** carga máx + 1RM Epley + volume; RPE como contexto.
