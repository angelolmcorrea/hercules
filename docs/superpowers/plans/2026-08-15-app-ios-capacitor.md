# App iOS via Capacitor (GPS em background + aviso de descanso local) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Embrulhar o PWA existente do Hércules num app iOS nativo (Capacitor), instalável só no iPhone do Angelo via AltStore (sem custo), com GPS que continua com a tela bloqueada na Corrida e aviso de descanso confiável via notificação local.

**Architecture:** Capacitor vive dentro de `apps/web` (mesmo pacote, mesmo build). Uma camada de adaptação por `Capacitor.isNativePlatform()` escolhe em runtime entre a implementação web (já existente, inalterada) e a nativa (novos plugins). Codemagic builda um `.ipa` sem assinatura; o AltServer no Windows do Angelo assina e instala usando um Apple ID grátis.

**Tech Stack:** Capacitor 8.5 (`@capacitor/core`, `@capacitor/ios`, `@capacitor/local-notifications`) — instalado sem pin na Task 1, mais novo que a versão 7 assumida ao escrever este plano; usa Swift Package Manager em vez de CocoaPods, sem `.xcworkspace`, ver nota na Task 2 — `@capacitor-community/background-geolocation`, Codemagic (CI, tier grátis), AltStore/AltServer (sideload).

**Spec:** [[../specs/2026-08-15-app-ios-capacitor-design.md]]

---

## Fase 0 — Provar a cadeia de build e instalação (spike, sem features do Hércules)

Esta fase existe pra isolar o risco menos validado do projeto (Codemagic gerando `.ipa` não assinado → AltServer instalando) antes de investir em GPS/notificação. Nenhuma linha de lógica de negócio muda aqui.

### Task 1: Criar o projeto Capacitor dentro de `apps/web`

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/capacitor.config.ts`
- Create: `apps/web/ios/` (gerado pelo Capacitor CLI)
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Instalar as dependências do Capacitor no pacote `@hercules/web`**

Run (da raiz do repo — lembrete: `pnpm` fora do PATH neste projeto, sempre via `corepack pnpm`):

```bash
corepack pnpm --filter @hercules/web add @capacitor/core @capacitor/ios
corepack pnpm --filter @hercules/web add -D @capacitor/cli
```

Expected: `apps/web/package.json` ganha `@capacitor/core` e `@capacitor/ios` em `dependencies`, `@capacitor/cli` em `devDependencies`.

- [ ] **Step 2: Criar `apps/web/capacitor.config.ts`**

```typescript
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.correainfo.hercules",
  appName: "Hércules",
  webDir: "dist",
};

export default config;
```

- [ ] **Step 3: Buildar o web (o `cap add ios` copia o conteúdo de `dist/`)**

Run: `corepack pnpm --filter @hercules/web build`
Expected: `apps/web/dist/` criado sem erro de typecheck.

- [ ] **Step 4: Gerar o projeto Xcode**

Run: `corepack pnpm --filter @hercules/web exec cap add ios`
Expected: cria `apps/web/ios/App/` com `App.xcworkspace`, `App.xcodeproj`, `Info.plist`, etc. Sem erro no console.

- [ ] **Step 5: Impedir que o Service Worker tente registrar dentro do WebView nativo**

O WKWebView do iOS (usado pelo Capacitor) não tem suporte confiável a Service Worker — registrar é inofensivo mas inútil ali, e é um ponto a menos pra debugar se o app não abrir na Fase 0. `apps/web/src/main.tsx` hoje (linhas 11-17) chama `registerSW` incondicionalmente:

```typescript
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    // Versão nova esperando: mostra o banner; aplicar() ativa o SW novo e recarrega.
    useAtualizacao.getState().marcar(() => { void updateSW(true); });
  },
});
```

Trocar por (adicionar o import de `Capacitor` no topo do arquivo, junto dos outros imports):

```typescript
import { Capacitor } from "@capacitor/core";
```

```typescript
if (!Capacitor.isNativePlatform()) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Versão nova esperando: mostra o banner; aplicar() ativa o SW novo e recarrega.
      useAtualizacao.getState().marcar(() => { void updateSW(true); });
    },
  });
}
```

- [ ] **Step 6: Conferir que o build web ainda passa**

Run: `corepack pnpm --filter @hercules/web build`
Expected: build limpo, sem erro de tipo.

- [ ] **Step 7: Commit**

```bash
git add apps/web/package.json apps/web/capacitor.config.ts apps/web/ios apps/web/src/main.tsx
git commit -m "feat: projeto Capacitor iOS dentro de apps/web"
```

---

### Task 2: `codemagic.yaml` — build sem assinatura

**Files:**
- Create: `codemagic.yaml` (raiz do repo)

- [ ] **Step 1: Criar o workflow**

```yaml
workflows:
  hercules-ios-unsigned:
    name: Hercules iOS (unsigned, AltStore sideload)
    max_build_duration: 30
    instance_type: mac_mini_m2
    environment:
      node: 24
    scripts:
      - name: Instalar pnpm via corepack
        script: corepack enable && corepack prepare pnpm@10.18.2 --activate
      - name: Instalar dependências
        script: pnpm install --frozen-lockfile
      - name: Build do web
        script: pnpm --filter @hercules/web build
      - name: Sincronizar projeto iOS
        script: pnpm --filter @hercules/web exec cap sync ios
      - name: Arquivar sem assinatura
        script: |
          cd apps/web/ios/App
          xcodebuild -project App.xcodeproj -scheme App -configuration Release \
            -archivePath "$CM_BUILD_DIR/App.xcarchive" -sdk iphoneos \
            CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive
      - name: Empacotar .ipa não assinado
        script: |
          mkdir -p "$CM_BUILD_DIR/Payload"
          cp -r "$CM_BUILD_DIR/App.xcarchive/Products/Applications/App.app" "$CM_BUILD_DIR/Payload/"
          cd "$CM_BUILD_DIR" && zip -r hercules-unsigned.ipa Payload
    artifacts:
      - $CM_BUILD_DIR/hercules-unsigned.ipa
```

**Nota de verificação:** `instance_type`, o nome exato da chave de artefato e o comportamento de `$CM_BUILD_DIR` são conforme a documentação pública do Codemagic no momento em que este plano foi escrito — não testado nessa combinação exata. Se o build falhar na Step 2 abaixo, o log do Codemagic mostra exatamente qual chave/comando não bate com a versão atual deles; ajustar ali, não é motivo pra redesenhar o resto.

**Correção pós-Task 1:** o plano originalmente previa `-workspace App.xcworkspace`, mas a Task 1 (commit `aba4889`) instalou Capacitor 8.5 (não 7 como o cabeçalho deste plano dizia), que gera o projeto iOS via Swift Package Manager por padrão — não existe `App.xcworkspace`, só `App.xcodeproj`. Já ajustado acima para `-project App.xcodeproj`.

- [ ] **Step 2: Commit**

```bash
git add codemagic.yaml
git commit -m "ci: workflow Codemagic pra build iOS sem assinatura"
```

---

### Task 3 (manual, checkpoint de saída da Fase 0): rodar o build e instalar no iPhone

Sem código nesta task — é o teste real que valida (ou invalida) a premissa da Fase 0 antes de qualquer feature.

- [ ] **Step 1:** Push da branch com os commits das Tasks 1-2 pro GitHub (repo privado).
- [ ] **Step 2:** Conectar o repo no Codemagic (app.codemagic.io → Add application → selecionar `hercules`), escolher o workflow `hercules-ios-unsigned`, iniciar build.
- [ ] **Step 3:** Se o build falhar: ler o log, ajustar `codemagic.yaml` (nome de scheme, versão de Xcode, etc.) e repetir — sem tocar em código de app até isso passar.
- [ ] **Step 4:** Build verde → baixar `hercules-unsigned.ipa` do painel do Codemagic.
- [ ] **Step 5:** Instalar o AltServer no Windows (altstore.io) e o app AltStore no iPhone (mesma rede wifi). Usar o AltServer pra instalar o `.ipa` baixado no iPhone.
- [ ] **Step 6:** Abrir o app "Hércules" no iPhone. Confirmado se abrir e mostrar a tela de login do Hércules (mesmo comportamento do PWA hoje).

**Critério de saída da Fase 0:** app abre no iPhone sem crash. Só then começa a Fase 1.

---

## Fase 1 — GPS em background na Corrida

### Task 4: função pura de conversão de fix nativo → `GeolocationPosition` — ✅ concluída (commit `9ba02ea`)

**Files:**
- Create: `apps/web/src/features/corrida/gps-posicao.ts`
- Test: `apps/web/src/features/corrida/gps-posicao.test.ts`

- [x] **Step 1: Escrever o teste**

```typescript
import { test } from "node:test";
import assert from "node:assert/strict";
import { comoGeolocationPosition } from "./gps-posicao.ts";

test("comoGeolocationPosition: preserva lat/lng/accuracy/altitude", () => {
  const pos = comoGeolocationPosition(-23.55, -46.63, 12, 760);
  assert.equal(pos.coords.latitude, -23.55);
  assert.equal(pos.coords.longitude, -46.63);
  assert.equal(pos.coords.accuracy, 12);
  assert.equal(pos.coords.altitude, 760);
});

test("comoGeolocationPosition: accuracy/altitude ausentes viram 0/null", () => {
  const pos = comoGeolocationPosition(-23.55, -46.63, null, null);
  assert.equal(pos.coords.accuracy, 0);
  assert.equal(pos.coords.altitude, null);
});
```

- [x] **Step 2: Rodar e confirmar que falha**

Run: `npx tsx --test apps/web/src/features/corrida/gps-posicao.test.ts`
Expected: FAIL — `gps-posicao.ts` não existe ainda.

- [x] **Step 3: Implementar**

```typescript
// Adapta um fix de GPS nativo (background-geolocation) pro mesmo formato que
// useRastreamento.ts já espera do navigator.geolocation.watchPosition — assim
// a lógica de filtragem/distância existente não precisa saber a origem do fix.
export function comoGeolocationPosition(
  latitude: number,
  longitude: number,
  accuracy: number | null,
  altitude: number | null,
): GeolocationPosition {
  const coords: GeolocationCoordinates = {
    latitude,
    longitude,
    accuracy: accuracy ?? 0,
    altitude: altitude ?? null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON() { return this; },
  };
  return { coords, timestamp: Date.now(), toJSON() { return this; } };
}
```

- [x] **Step 4: Rodar e confirmar que passa**

Run: `npx tsx --test apps/web/src/features/corrida/gps-posicao.test.ts`
Expected: PASS, 2 testes.

- [x] **Step 5: Commit**

```bash
git add apps/web/src/features/corrida/gps-posicao.ts apps/web/src/features/corrida/gps-posicao.test.ts
git commit -m "feat: conversao de fix nativo de GPS para GeolocationPosition"
```

---

### Task 5: plugin de background geolocation + permissões no `Info.plist` — concluída (commits `ee5236b`, fix `764df2d`)

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/src/features/corrida/gps-nativo.ts`
- Modify: `apps/web/ios/App/App/Info.plist`

- [x] **Step 1: Instalar o plugin**

Run: `corepack pnpm --filter @hercules/web add @capacitor-community/background-geolocation`

**Nota de verificação:** a API abaixo (`addWatcher`/`removeWatcher`, formato do callback `(location, error) => ...`, campos `backgroundMessage`/`distanceFilter`) é conforme a documentação pública do plugin. Conferir o `README.md` dentro de `node_modules/@capacitor-community/background-geolocation` contra o que está aqui antes de seguir — se algum nome de método/campo mudou de versão, ajustar só isso, a estrutura do resto do arquivo continua válida.

- [x] **Step 2: Criar `gps-nativo.ts`**

```typescript
import { Capacitor } from "@capacitor/core";
import { BackgroundGeolocation } from "@capacitor-community/background-geolocation";
import { comoGeolocationPosition } from "./gps-posicao.ts";

export type CallbackPosicao = (pos: GeolocationPosition) => void;
export type CallbackErro = (e: GeolocationPositionError) => void;
export interface Rastreador { parar: () => void; }

// Fonte única de GPS pra useRastreamento.ts: no navegador usa a Geolocation API
// padrão (pausa com tela bloqueada); no app nativo usa background-geolocation,
// que continua entregando fixes com a tela bloqueada via UIBackgroundModes.
export function iniciarWatch(onPos: CallbackPosicao, onErr: CallbackErro): Rastreador {
  if (!Capacitor.isNativePlatform()) {
    const id = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 15000,
    });
    return { parar: () => navigator.geolocation.clearWatch(id) };
  }

  let watcherId: string | null = null;
  void BackgroundGeolocation.addWatcher(
    {
      backgroundMessage: "Rastreando sua corrida",
      backgroundTitle: "Hércules",
      requestPermissions: true,
      distanceFilter: 3,
    },
    (location, error) => {
      if (error) {
        onErr({ code: 1, message: error.message } as GeolocationPositionError);
        return;
      }
      if (!location) return;
      onPos(comoGeolocationPosition(location.latitude, location.longitude, location.accuracy ?? null, location.altitude ?? null));
    },
  ).then((id) => { watcherId = id; });

  return {
    parar: () => { if (watcherId) void BackgroundGeolocation.removeWatcher({ id: watcherId }); },
  };
}
```

- [x] **Step 3: Adicionar as permissões de localização no `Info.plist`**

Abrir `apps/web/ios/App/App/Info.plist` (existe desde a Task 1) e adicionar estas chaves dentro do `<dict>` principal, antes do `</dict>` de fechamento:

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>O Hércules usa sua localização pra registrar o trajeto da corrida.</string>
<key>NSLocationAlwaysAndWhenInUseUsageDescription</key>
<string>O Hércules usa sua localização em segundo plano pra continuar registrando o trajeto da corrida com a tela bloqueada.</string>
<key>UIBackgroundModes</key>
<array>
  <string>location</string>
</array>
```

- [x] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/features/corrida/gps-nativo.ts apps/web/ios/App/App/Info.plist
git commit -m "feat: plugin de background geolocation e permissoes de localizacao"
```

---

### Task 6: ligar `useRastreamento.ts` no `iniciarWatch` — concluída (commits `73c4337`, fix `17b45eb`)

**Files:**
- Modify: `apps/web/src/features/corrida/useRastreamento.ts:1-3` (imports), `:61` (ref), `:168-172` (watch), `:185` (cleanup), `:192` (finalizar)

- [x] **Step 1: Import**

No topo do arquivo (`apps/web/src/features/corrida/useRastreamento.ts`, junto dos outros imports):

```typescript
import { iniciarWatch, type Rastreador } from "./gps-nativo.ts";
```

- [x] **Step 2: Trocar a ref**

Linha 61, de:

```typescript
const watchId = useRef<number | null>(null);
```

para:

```typescript
const rastreadorRef = useRef<Rastreador | null>(null);
```

- [x] **Step 3: Trocar a criação do watch**

Linhas 168-172, de:

```typescript
    watchId.current = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 15000,
    });
```

para:

```typescript
    rastreadorRef.current = iniciarWatch(onPos, onErr);
```

- [x] **Step 4: Trocar a limpeza no cleanup do efeito**

Linha 185, de:

```typescript
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
```

para:

```typescript
      rastreadorRef.current?.parar();
```

- [x] **Step 5: Trocar a limpeza em `finalizar()`**

Linha 192, de:

```typescript
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
```

para:

```typescript
    rastreadorRef.current?.parar();
```

- [x] **Step 6: Typecheck**

Run: `corepack pnpm --filter @hercules/web typecheck`
Expected: sem erro.

- [x] **Step 7: Commit**

```bash
git add apps/web/src/features/corrida/useRastreamento.ts
git commit -m "feat: useRastreamento usa iniciarWatch (nativo com tela bloqueada, web como antes)"
```

---

### Task 7 (manual): validar GPS com tela bloqueada de verdade

- [ ] **Step 1:** Rebuildar e reinstalar no iPhone via a mesma cadeia da Task 3 (Codemagic → AltServer).
- [ ] **Step 2:** Iniciar uma corrida no app nativo, conceder permissão "Sempre" quando solicitado.
- [ ] **Step 3:** Andar/correr um trajeto real de uns 5-10 minutos com a tela bloqueada por trechos de 1+ minuto.
- [ ] **Step 4:** Conferir no mapa/estatísticas ao final que a distância/trajeto não tem os "gaps" (múltiplos segmentos desconectados) que apareceriam na versão web hoje nesse mesmo cenário.

**Critério de saída da Fase 1:** trajeto contínuo sem segmentação por bloqueio de tela.

---

## Fase 2 — Aviso de descanso via notificação local

### Task 8: id numérico determinístico (LocalNotifications exige `id: number`)

**Files:**
- Create: `apps/web/src/features/descanso/id-numerico.ts`
- Test: `apps/web/src/features/descanso/id-numerico.test.ts`

- [ ] **Step 1: Escrever o teste**

```typescript
import { test } from "node:test";
import assert from "node:assert/strict";
import { idParaNumero } from "./id-numerico.ts";

test("idParaNumero: mesmo id sempre gera o mesmo numero", () => {
  assert.equal(idParaNumero("01HXYZDESCANSO"), idParaNumero("01HXYZDESCANSO"));
});

test("idParaNumero: ids diferentes geram numeros diferentes", () => {
  assert.notEqual(idParaNumero("01HXYZAAAA"), idParaNumero("01HXYZBBBB"));
});

test("idParaNumero: sempre nao-negativo", () => {
  assert.ok(idParaNumero("qualquer-coisa-de-tamanho-variado-0123456789") >= 0);
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx tsx --test apps/web/src/features/descanso/id-numerico.test.ts`
Expected: FAIL — arquivo não existe.

- [ ] **Step 3: Implementar**

```typescript
// LocalNotifications (iOS/Capacitor) exige id numerico; a fila de descanso usa
// ids gerados por novoId() (ULID, string). Hash simples e deterministico —
// colisao teoricamente possivel mas irrelevante aqui: no maximo 1 descanso
// agendado por vez, e agendar() com o mesmo id novo simplesmente substitui.
export function idParaNumero(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) & 0x7fffffff;
  }
  return h;
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npx tsx --test apps/web/src/features/descanso/id-numerico.test.ts`
Expected: PASS, 3 testes.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/descanso/id-numerico.ts apps/web/src/features/descanso/id-numerico.test.ts
git commit -m "feat: hash deterministico de id de descanso para numero (LocalNotifications)"
```

---

### Task 9: `notificacoes-nativas.ts`

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/src/features/descanso/notificacoes-nativas.ts`

- [ ] **Step 1: Instalar o plugin**

Run: `corepack pnpm --filter @hercules/web add @capacitor/local-notifications`

- [ ] **Step 2: Implementar**

```typescript
import { LocalNotifications } from "@capacitor/local-notifications";
import { idParaNumero } from "./id-numerico.ts";

let permissaoPedida = false;

// Chamar uma vez, cedo (no boot do app nativo). O proprio iOS mostra o dialogo
// do sistema; nao precisa de gesto do usuario como o Web Push exige.
export async function pedirPermissaoNotificacao(): Promise<void> {
  if (permissaoPedida) return;
  permissaoPedida = true;
  await LocalNotifications.requestPermissions();
}

export async function agendarDescansoNativo(id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [{
      id: idParaNumero(id),
      title: titulo,
      body: corpo,
      schedule: { at: new Date(Date.now() + atrasoSeg * 1000) },
      // No iOS, sem "sound" a notificacao chega muda (nao ha som padrao implicito
      // como no Android). O plugin nao expoe o som padrao real da Apple; qualquer
      // nome que nao seja um arquivo empacotado (caso de "default") cai no fallback
      // do iOS pro som padrao do sistema.
      sound: "default",
    }],
  });
}

export async function cancelarDescansoNativo(id: string): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: idParaNumero(id) }] });
}
```

Som: fica no padrão do sistema por enquanto (já resolve entrega — controlada pelo SO, não pelo Safari). Som customizado exige adicionar um arquivo `.wav` direto no projeto Xcode (fora do controle do build web) — fica pra quando/se fizer falta.

**Correção pós-Task 9:** a frase acima originalmente dizia que som/vibração vinham de graça do SO sem precisar de campo nenhum. Falso pro iOS — revisão da integração da Fase 2 (antes da Task 12) achou que `@capacitor/local-notifications@8.3.0` só toca som no iOS se o campo `sound` vier preenchido (`dist/esm/definitions.d.ts:665`: "no sound on iOS" se omitido; `LocalNotificationsPlugin.swift:472-474` só atribui `content.sound` dentro de um `if let sound = ...`). Sem isso a notificação chegava muda com a tela bloqueada — justamente o caso que a Fase 2 existe pra cobrir. Corrigido no código com `sound: "default"`: o plugin não expõe `UNNotificationSound.default` da Apple, mas qualquer string que não bata com um arquivo empacotado (`resolveSound`, `LocalNotificationsPlugin.swift:493-512`) cai no fallback do iOS pro som padrão do sistema — funciona, mas via fallback, não API explícita. Som customizado (`.wav` no Xcode) continua fora de escopo.

- [ ] **Step 3: Typecheck**

Run: `corepack pnpm --filter @hercules/web typecheck`
Expected: sem erro.

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/features/descanso/notificacoes-nativas.ts
git commit -m "feat: agendamento de notificacao local de descanso"
```

---

### Task 10: dispatcher web/nativo e troca no `SessaoPage.tsx`

**Files:**
- Create: `apps/web/src/features/descanso/descanso-dispatch.ts`
- Modify: `apps/web/src/routes/SessaoPage.tsx:18`

- [ ] **Step 1: Criar o dispatcher**

```typescript
import { Capacitor } from "@capacitor/core";
import { agendarDescanso as agendarDescansoWeb, cancelarDescanso as cancelarDescansoWeb } from "./descanso.api.ts";
import { agendarDescansoNativo, cancelarDescansoNativo } from "./notificacoes-nativas.ts";

// Mesmas assinaturas de descanso.api.ts — SessaoPage.tsx nao precisa saber
// qual implementacao esta rodando, so troca de onde importa.
export const agendarDescanso = (id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> =>
  Capacitor.isNativePlatform()
    ? agendarDescansoNativo(id, atrasoSeg, titulo, corpo)
    : agendarDescansoWeb(id, atrasoSeg, titulo, corpo);

export const cancelarDescanso = (id: string): Promise<void> =>
  Capacitor.isNativePlatform() ? cancelarDescansoNativo(id) : cancelarDescansoWeb(id);
```

- [ ] **Step 2: Trocar o import em `SessaoPage.tsx`**

Linha 18, de:

```typescript
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso.api.ts";
```

para:

```typescript
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso-dispatch.ts";
```

Nenhuma outra linha de `SessaoPage.tsx` muda — `iniciarDescanso`, `fimDescanso` e `ajustarDescanso` (linhas 218-251) chamam `agendarDescanso`/`cancelarDescanso` exatamente como hoje.

- [ ] **Step 3: Typecheck**

Run: `corepack pnpm --filter @hercules/web typecheck`
Expected: sem erro.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/descanso/descanso-dispatch.ts apps/web/src/routes/SessaoPage.tsx
git commit -m "feat: SessaoPage usa notificacao local quando nativo, push quando web"
```

---

### Task 11: pedir permissão de notificação no boot (nativo)

**Files:**
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Importar e chamar no boot**

Em `apps/web/src/main.tsx`, adicionar o import junto dos demais:

```typescript
import { pedirPermissaoNotificacao } from "./features/descanso/notificacoes-nativas.ts";
```

E dentro do bloco `if (!Capacitor.isNativePlatform()) { ... }` criado na Task 1 Step 5, adicionar o `else` correspondente logo depois:

```typescript
if (!Capacitor.isNativePlatform()) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Versão nova esperando: mostra o banner; aplicar() ativa o SW novo e recarrega.
      useAtualizacao.getState().marcar(() => { void updateSW(true); });
    },
  });
} else {
  void pedirPermissaoNotificacao();
}
```

- [ ] **Step 2: Typecheck e build**

Run: `corepack pnpm --filter @hercules/web build`
Expected: sem erro.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/main.tsx
git commit -m "feat: pede permissao de notificacao local no boot do app nativo"
```

---

### Task 12 (manual): validar o aviso de descanso com tela bloqueada

- [ ] **Step 1:** Rebuildar e reinstalar no iPhone via a mesma cadeia da Task 3 (Codemagic → AltServer). Conceder permissão de notificação quando o app abrir.
- [ ] **Step 2:** Numa sessão de treino, iniciar um descanso curto (ex.: 20s), bloquear a tela imediatamente.
- [ ] **Step 3:** Repetir esse teste **5 vezes** (cobre a intermitência relatada no push atual — 1 acerto isolado não prova nada).
- [ ] **Step 4:** Em cada repetição, conferir: a notificação chegou no horário certo (±2s), com som e vibração do sistema.

**Critério de saída da Fase 2:** 5 de 5 avisos chegam no horário, com som/vibração.

---

## Self-review (feito ao escrever este plano)

- **Cobertura da spec:** escopo (Fase 0-2), arquitetura (Task 1), fluxo de GPS (Tasks 4-7), fluxo de descanso (Tasks 8-12), pipeline/validação (Tasks 2-3), casos de borda de permissão negada (comportamento já é o fallback natural — sem branch extra de código, documentado nas notas de cada task) — todos cobertos.
- **Sem placeholders:** nenhum "TBD"/"implementar depois" — as duas únicas incertezas reais (API exata do plugin de background-geolocation, sintaxe exata do Codemagic) estão marcadas como "nota de verificação" com uma ação concreta (conferir o README instalado / ler o log do Codemagic), não deixadas em aberto.
- **Consistência de tipos:** `Rastreador`/`iniciarWatch` (Task 5) usado sem alteração de assinatura na Task 6; `idParaNumero` (Task 8) usado sem alteração de assinatura na Task 9; `agendarDescanso`/`cancelarDescanso` (Task 10) mantêm a assinatura exata de `descanso.api.ts` — conferido.
