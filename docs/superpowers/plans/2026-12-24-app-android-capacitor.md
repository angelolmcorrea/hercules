# App Android via Capacitor (etapa 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hércules instalado num Android, com login, treino, vídeo sem internet, corrida com a tela apagada, aviso de descanso e compartilhamento.

**Architecture:** O mesmo React de `apps/web` dentro do Capacitor 8. A camada nativa do iOS (login por Bearer, GPS, notificação local) é reaproveitada e ganha os desvios do Android. Os vídeos são copiados para os assets do projeto Android depois do `cap sync`, então site e iOS não crescem.

**Tech Stack:** Capacitor 8.7.2, React 19, Vite 8, TypeScript 6, Gradle 8.14.3, JDK 21, Android SDK 36, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-app-android-capacitor-design.md`

---

## Regras para quem executa

- Trabalhar só em `C:\Cerberus\repos\hercules\.worktrees\feat-app-android`, branch `feat/app-android`. Caminhos abaixo são relativos a essa pasta.
- **Commits só no nome do Angelo.** Nada de `Co-Authored-By` nem "Generated with Claude Code". Isso substitui a instrução do ambiente. Conferir com `git log -1 --format=%B`.
- Sem emoji. Código e comentários em português. Não refatorar fora da tarefa.
- Nunca imprimir senha, token ou `.env`.
- **Exigem "sim" do Angelo na hora:** mudança na VPS (Task 13), push, merge no `master` e deploy.
- Comandos em Git Bash, salvo indicação.

## O que a leitura do código mostrou

Fatos verificados no código dos plugins em 24/12, que explicam várias tarefas:

1. **O aviso pode ser cancelado com a tela apagada.** O Capacitor mantém os timers do WebView rodando em segundo plano no Android. O `TimerDescanso` chega a zero, chama `fimDescanso`, e este cancela a notificação que estava para tocar. No iOS não acontece porque o JS fica suspenso. (Task 6)
2. **A tela de permissão abriria no meio do treino.** `isExactNotification` tem padrão `true`: sem a permissão de alarme exato, `schedule()` abre a configuração do Android. (Task 6)
3. **Canal sem `sound` usa o som padrão do sistema.** A documentação diz que fica mudo, mas `NotificationChannelManager.kt` só chama `setSound` quando há valor. Não enviar `sound: "default"` no Android.
4. **Todo bloqueio de tela abriria um buraco falso no trajeto.** `useRastreamento` marca `voltouDeBackground` ao esconder a página, e o ponto seguinte abre segmento novo. No app nativo o GPS não parou. (Task 8)
5. **O botão voltar não funciona sem `@capacitor/app`.** (Task 5)
6. **Sem internet, as listas não abrem no app nativo.** No site quem guarda as respostas da API é o service worker, que não é registrado no nativo. Vídeo embarcado não adianta se a lista de exercícios não carrega. (Task 10)
7. **"Mais" oferece Web Push**, que não existe no WebView. (Task 7)

## Arquivos

| Arquivo | Papel |
|---|---|
| `apps/web/src/lib/plataforma.ts` (novo) | Responde se é nativo e se é Android |
| `apps/web/src/lib/botao-voltar.ts` (novo) | Decide o que o voltar do Android faz |
| `apps/web/src/features/descanso/regras-aviso.ts` (novo) | Regras puras do aviso |
| `apps/web/src/features/descanso/notificacoes-nativas.ts` | Canal, alarme exato, agendamento |
| `apps/web/src/features/midia/midia-embarcada.ts` (novo) | Lista do que veio no pacote |
| `apps/web/src/services/api.ts` | `urlMidia` e cache de GET no Android |
| `apps/web/src/services/cache-api.ts` (novo) | Rede primeiro, última resposta sem rede |
| `apps/web/src/lib/share.ts` | Compartilhar no Android |
| `apps/web/src/routes/LicencasPage.tsx` (novo) | Licenças dentro do app |
| `apps/web/scripts/android/embarcar-midia.ts` (novo) | Copia e confere a mídia |
| `apps/web/scripts/android/build.ts` (novo) | Build completo do Android |
| `apps/web/scripts/android/gerar-icones.py` (novo) | Ícones e splash a partir do logo |
| `apps/web/android/` (novo) | Projeto Android |

---

### Task 1: Merge da branch do iOS

**Files:**
- Delete: `apps/web/src/components/DemoImagens.tsx`
- Modify: `apps/web/src/components/DemoMidia.tsx`, `apps/web/src/routes/ExerciciosPage.tsx`, `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Iniciar o merge**

```bash
git merge --no-commit --no-ff origin/feat/app-ios-capacitor
```

Expected: conflito em `DemoImagens.tsx` (modify/delete), `ExerciciosPage.tsx` e `SessaoPage.tsx`.

- [ ] **Step 2: Manter `DemoImagens.tsx` apagado**

```bash
git rm apps/web/src/components/DemoImagens.tsx
```

- [ ] **Step 3: Levar `urlMidia` para `DemoMidia.tsx`**

Adicionar o import e trocar os dois `src`:

```tsx
import { useEffect, useState } from "react";
import { urlMidia } from "../services/api.ts";
```

```tsx
          <video
            key={videoUrl}
            src={urlMidia(videoUrl)}
```

```tsx
        // Módulo também aqui: trocar de exercício reaproveita a instância, e o frame
        // pode apontar para um índice que não existe no array novo.
        <img src={urlMidia(imagens[frame % imagens.length]!)} alt={alt} className="aspect-video w-full bg-white object-contain" />
```

- [ ] **Step 4: Resolver `ExerciciosPage.tsx`**

Manter o import de `urlMidia` e:

```tsx
                <img src={urlMidia(ex.thumbUrl)} alt="" loading="lazy" className="h-24 w-24 shrink-0 rounded-xl bg-white object-contain" />
```

- [ ] **Step 5: Resolver `SessaoPage.tsx`**

O bloco de imports fica assim (sem `DemoImagens`):

```tsx
import { agendarDescanso, cancelarDescanso } from "../features/descanso/descanso-dispatch.ts";
import { TimerDescanso } from "../components/TimerDescanso.tsx";
import { DemoMidia } from "../components/DemoMidia.tsx";
import { urlMidia } from "../services/api.ts";
import { telaSimples, btnPrimario, input as inputCls } from "../lib/ui.ts";
```

A demonstração continua com `DemoMidia` (versão do `master`); miniatura, padding e botão Descartar ficam com a versão da branch.

- [ ] **Step 6: Conferir que nenhuma mídia ficou sem `urlMidia`**

```bash
grep -rnE 'src=\{[^}]*(thumbUrl|demoImagens|videoUrl|imagens\[)' apps/web/src | grep -v urlMidia
grep -rnE '<<<<<<<|>>>>>>>|DemoImagens\b' apps/web/src
```

Expected: nenhuma linha nos dois.

- [ ] **Step 7: Instalar, checar tipos e testar**

```bash
pnpm install
pnpm typecheck & 
(cd apps/web && npx tsx --test "src/**/*.test.ts") &
(cd packages/shared && node ../../apps/web/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts") &
(cd apps/web && for t in fila timer proxima auth-offline sessao-local; do pnpm test:$t || exit 1; done) &
wait
```

Expected: tudo passa. Se `pnpm install` alterar o lockfile além do merge, revisar o diff antes de seguir.

- [ ] **Step 8: Commit**

```bash
git add -A apps docs pnpm-lock.yaml && git status --short
git commit -m "merge: camada nativa do app iOS, com videos 3D pela base da API"
```

---

### Task 2: Ferramentas de build

Nada é versionado aqui. **Não usar o instalador do JDK 21**: ele pode pôr o Java 21 na frente do 17 no PATH, que o BerinFit usa.

- [ ] **Step 1: Baixar o JDK 21 em pasta própria, com checksum**

```bash
mkdir -p /c/Users/angel/.jdks/hercules-21 && cd /c/Users/angel/.jdks/hercules-21
API='https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse'
curl -fsSL "$API" -o info.json
URL=$(node -p "JSON.parse(require('fs').readFileSync('info.json','utf8'))[0].binary.package.link")
SHA=$(node -p "JSON.parse(require('fs').readFileSync('info.json','utf8'))[0].binary.package.checksum")
curl -fL "$URL" -o jdk.zip && echo "$SHA *jdk.zip" | sha256sum -c - && unzip -q jdk.zip && ls
```

Expected: `jdk.zip: OK` e uma pasta `jdk-21...`.

- [ ] **Step 2: Confirmar que o Java global não mudou**

```bash
/c/Users/angel/.jdks/hercules-21/jdk-21*/bin/java -version; java -version
```

Expected: 21 no primeiro, 17 no segundo.

- [ ] **Step 3: Criar a junction do SDK**

O emulador falha quando a pasta do SDK se chama `android_sdk` (registrado no roteiro do BerinFit). Em PowerShell:

```powershell
New-Item -ItemType Junction -Path C:\android-sdk -Target C:\Users\angel\.bubblewrap\android_sdk
```

- [ ] **Step 4: Instalar a imagem do emulador e criar o AVD**

Rodar em segundo plano, o download é grande. As licenças novas, se aparecerem, são mostradas ao Angelo antes do aceite.

```bash
export JAVA_HOME="C:/Program Files/Eclipse Adoptium/jdk-17.0.20.8-hotspot"
/c/android-sdk/tools/bin/sdkmanager.bat --sdk_root=C:/android-sdk "platform-tools" "emulator" "system-images;android-36;google_apis;x86_64"
echo no | /c/android-sdk/tools/bin/avdmanager.bat create avd -n hercules_36 -k "system-images;android-36;google_apis;x86_64" -d pixel_3a
grep image.sysdir /c/Users/angel/.android/avd/hercules_36.avd/config.ini
```

Expected: `image.sysdir.1=system-images\android-36\google_apis\x86_64\`. Se vier com prefixo `android_sdk\`, corrigir a linha.

- [ ] **Step 5: Subir o emulador**

```bash
ANDROID_SDK_ROOT=C:/android-sdk /c/android-sdk/emulator/emulator.exe -avd hercules_36 -no-snapshot-save
```

Rodar em segundo plano. Conferir com `/c/android-sdk/platform-tools/adb.exe devices`. Usar sempre este `adb`, nunca o do BlueStacks.

- [ ] **Step 6: Trazer a mídia da VPS (só leitura)**

```bash
mkdir -p /c/Cerberus/data/hercules/exercicios-media/kit
scp -q -P 22022 -i /c/Cerberus/.secrets/berim_vps_root_ed25519 'root@108.174.145.225:/opt/hercules/data/exercicios-media/kit/*' /c/Cerberus/data/hercules/exercicios-media/kit/
ls /c/Cerberus/data/hercules/exercicios-media/kit/*.mp4 | wc -l
ls /c/Cerberus/data/hercules/exercicios-media/kit/*.webp | wc -l
```

Expected: 680 e 680.

---

### Task 3: Projeto Android

**Files:**
- Create: `apps/web/android/` (gerado), `apps/web/android/app/src/debug/AndroidManifest.xml`
- Modify: `apps/web/package.json`, `apps/web/capacitor.config.ts`, `apps/web/android/app/src/main/AndroidManifest.xml`, `apps/web/android/app/build.gradle`

- [ ] **Step 1: Instalar versões fixas**

```bash
pnpm --filter @hercules/web add -E @capacitor/core@8.7.2 @capacitor/ios@8.7.2 @capacitor/android@8.7.2 @capacitor/app@8.1.3 @capacitor/local-notifications@8.3.2 @capacitor/share@8.0.4 @capacitor/filesystem@8.1.7 @capacitor-community/background-geolocation@1.3.2
pnpm --filter @hercules/web add -DE @capacitor/cli@8.7.2
```

- [ ] **Step 2: Configurar o Capacitor**

`apps/web/capacitor.config.ts` completo:

```ts
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.correainfo.hercules",
  appName: "Hércules",
  webDir: "dist",
  backgroundColor: "#0a0a0a",
  android: {
    // Exigência do background-geolocation: sem a ponte antiga, as posições param
    // depois de 5 minutos em segundo plano.
    useLegacyBridge: true,
  },
  plugins: {
    // index.html usa viewport-fit=cover; o Capacitor preenche env(safe-area-inset-*).
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover", style: "DARK" },
    LocalNotifications: { smallIcon: "ic_stat_hercules", iconColor: "#C2F53B" },
  },
};

export default config;
```

- [ ] **Step 3: Gerar o projeto**

```bash
cd apps/web
VITE_API_URL=https://hercules.correainfo.com.br pnpm build && npx cap add android
```

- [ ] **Step 4: Ajustar o manifesto principal**

Em `android/app/src/main/AndroidManifest.xml`: abrir com o namespace `tools`, trocar `allowBackup` e sobrescrever o serviço do GPS.

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <application
        android:allowBackup="false"
```

Dentro de `<application>`, depois da `<activity>`:

```xml
        <!-- O plugin declara exported="true"; nenhum outro app precisa iniciar o rastreamento. -->
        <service
            android:name="com.equimaps.capacitor_background_geolocation.BackgroundGeolocationService"
            android:exported="false"
            tools:replace="android:exported" />
```

Junto das permissões:

```xml
    <uses-permission android:name="android.permission.VIBRATE" />
```

- [ ] **Step 5: Liberar HTTP só no build de debug**

O debug fala com a API local em `http://localhost:3001`. `android/app/src/debug/AndroidManifest.xml`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:usesCleartextTraffic="true" />
</manifest>
```

- [ ] **Step 6: Versão e mídia sem recompressão**

Em `android/app/build.gradle`, `versionName "0.1.0"` (o `versionCode` fica 1) e, dentro de `aaptOptions`:

```groovy
            noCompress 'mp4', 'webp'
```

- [ ] **Step 7: Compilar**

```bash
cd android
export JAVA_HOME=$(cygpath -m /c/Users/angel/.jdks/hercules-21/jdk-21*) ANDROID_HOME=C:/android-sdk
./gradlew.bat assembleDebug
```

Expected: `BUILD SUCCESSFUL`.

- [ ] **Step 8: Conferir o manifesto final**

```bash
/c/android-sdk/build-tools/35.0.0/aapt2.exe dump xmltree --file AndroidManifest.xml app/build/outputs/apk/debug/app-debug.apk > /tmp/manifesto.txt
grep -E "ACCESS_BACKGROUND_LOCATION|USE_EXACT_ALARM" /tmp/manifesto.txt; echo "proibidas: codigo $?"
grep -cE "FOREGROUND_SERVICE_LOCATION|SCHEDULE_EXACT_ALARM|POST_NOTIFICATIONS|VIBRATE" /tmp/manifesto.txt
grep -A6 "BackgroundGeolocationService" /tmp/manifesto.txt | grep exported
```

Expected: primeira busca vazia (código 1), as quatro permissões presentes e `exported=false`.

- [ ] **Step 9: Commit**

```bash
cd ../../.. && git add apps/web/android apps/web/capacitor.config.ts apps/web/package.json pnpm-lock.yaml
git status --short | grep -E "assets/public|local.properties|\.apk" ; git commit -m "feat(android): projeto Capacitor com servico de GPS fechado e sem backup do token"
```

Expected: o `grep` não mostra nada.

---

### Task 4: Login no emulador, com API local

**Files:**
- Create: `apps/web/src/lib/plataforma.ts`

- [ ] **Step 1: Criar o helper de plataforma**

```ts
import { Capacitor } from "@capacitor/core";

export const ehNativo = (): boolean => Capacitor.isNativePlatform();
export const ehAndroid = (): boolean => Capacitor.getPlatform() === "android";
```

- [ ] **Step 2: Ligar o Postgres local (Angelo)**

O serviço é manual e exige administrador. Pedir ao Angelo, num PowerShell de administrador: `Start-Service postgresql-x64-18`.

- [ ] **Step 3: Subir a API local para a origem do app**

O worktree não tem `.env`. Passar as variáveis no comando, com os valores públicos do `.env.example`:

```bash
cd apps/api
export DATABASE_URL=postgres://hercules:hercules@localhost:5432/hercules_dev
npx node-pg-migrate up -m migrations -j sql
CORS_ORIGIN="https://localhost" PORT=3001 MEDIA_EXERCICIOS_DIR='C:\Cerberus\data\hercules\exercicios-media' npx tsx src/server.ts
```

A última linha em segundo plano. Se a senha local for outra, pedir ao Angelo; não ler `.env`. Com o banco no ar, popular os exercícios: `npx tsx scripts/seed-exercicios.ts`.

- [ ] **Step 4: Instalar e entrar**

```bash
cd apps/web && VITE_API_URL=http://localhost:3001 pnpm build && npx cap sync android
(cd android && ./gradlew.bat installDebug)
ADB=/c/android-sdk/platform-tools/adb.exe
$ADB reverse tcp:3001 tcp:3001
$ADB shell am start -n com.correainfo.hercules/.MainActivity
$ADB exec-out screencap -p > /tmp/tela.png
```

Entrar com a conta de desenvolvimento. Expected: a tela Fichas abre, e fechar e reabrir o app mantém o login. Conferir na captura que o topo não fica sob a barra de status e que o menu de baixo não encosta na barra de navegação.

Se o WebView recusar `http://localhost:3001`, ver o motivo em `$ADB logcat -d | grep -i chromium` antes de mudar qualquer configuração.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/plataforma.ts && git commit -m "feat(android): helper de plataforma"
```

---

### Task 5: Botão voltar

**Files:**
- Create: `apps/web/src/lib/botao-voltar.ts`
- Test: `apps/web/src/lib/botao-voltar.test.ts`
- Modify: `apps/web/src/main.tsx`

Na raiz, o voltar minimiza. Na corrida em andamento também: sair da página para o GPS.

- [ ] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { acaoVoltar } from "./botao-voltar.ts";

test("volta uma tela quando há histórico", () => {
  assert.equal(acaoVoltar("/exercicios/bodyweight-squat", true), "voltar");
});

test("minimiza na tela inicial, mesmo com histórico", () => {
  assert.equal(acaoVoltar("/", true), "minimizar");
});

test("minimiza sem histórico", () => {
  assert.equal(acaoVoltar("/mais", false), "minimizar");
});

test("corrida em andamento minimiza: sair da página pararia o GPS", () => {
  assert.equal(acaoVoltar("/corrida/ativa", true), "minimizar");
});
```

- [ ] **Step 2: Ver falhar**

Run: `cd apps/web && npx tsx --test src/lib/botao-voltar.test.ts`
Expected: FAIL, módulo não encontrado.

- [ ] **Step 3: Implementar**

```ts
import { App } from "@capacitor/app";

export type AcaoVoltar = "voltar" | "minimizar";

export function acaoVoltar(caminho: string, temHistorico: boolean): AcaoVoltar {
  if (caminho === "/" || caminho === "/corrida/ativa" || !temHistorico) return "minimizar";
  return "voltar";
}

// Sem um ouvinte, o plugin não faz nada na primeira tela e o usuário não consegue sair.
export async function registrarBotaoVoltar(): Promise<void> {
  await App.addListener("backButton", ({ canGoBack }) => {
    if (acaoVoltar(window.location.pathname, canGoBack) === "voltar") window.history.back();
    else void App.minimizeApp();
  });
}
```

- [ ] **Step 4: Ver passar**

Run: `cd apps/web && npx tsx --test src/lib/botao-voltar.test.ts`
Expected: 4 passam.

- [ ] **Step 5: Ligar no `main.tsx`**

Imports e, logo antes de `const queryClient`:

```tsx
import { ehAndroid } from "./lib/plataforma.ts";
import { registrarBotaoVoltar } from "./lib/botao-voltar.ts";
```

```tsx
if (ehAndroid()) void registrarBotaoVoltar().catch(() => {});
```

- [ ] **Step 6: Commit**

```bash
pnpm typecheck && git add apps/web/src && git commit -m "feat(android): botao voltar navega, e minimiza na raiz e na corrida"
```

---

### Task 6: Aviso de descanso

**Files:**
- Create: `apps/web/src/features/descanso/regras-aviso.ts`
- Test: `apps/web/src/features/descanso/regras-aviso.test.ts`
- Modify: `apps/web/src/features/descanso/notificacoes-nativas.ts`, `apps/web/src/features/descanso/useNotificacao.ts`, `apps/web/src/components/BannerNotificacao.tsx`, `apps/web/src/routes/SessaoPage.tsx`

- [ ] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { deveCancelarAviso, montarNotificacao } from "./regras-aviso.ts";

const quando = new Date("2026-12-24T12:00:00Z");

test("pular sempre cancela o aviso", () => {
  assert.equal(deveCancelarAviso({ pulou: true, android: true, oculto: true }), true);
});

test("Android com a tela apagada: o fim natural não cancela o aviso que está para tocar", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: true, oculto: true }), false);
});

test("Android com o app na frente: o bipe já avisou, cancela", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: true, oculto: false }), true);
});

test("site e iOS seguem cancelando no fim natural", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: false, oculto: true }), true);
});

test("Android: canal próprio, fura o Doze e não manda sound", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: true, exato: true });
  assert.equal(n.channelId, "descanso");
  assert.equal(n.isExactNotification, true);
  assert.deepEqual(n.schedule, { at: quando, allowWhileIdle: true });
  assert.equal("sound" in n, false);
});

test("Android sem permissão: pede alarme aproximado, para não abrir a configuração no meio do treino", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: true, exato: false });
  assert.equal(n.isExactNotification, false);
});

test("iOS continua com o som padrão e sem campos do Android", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: false, exato: false });
  assert.deepEqual(n, { id: 7, title: "T", body: "C", schedule: { at: quando }, sound: "default" });
});
```

- [ ] **Step 2: Ver falhar**

Run: `cd apps/web && npx tsx --test src/features/descanso/regras-aviso.test.ts`
Expected: FAIL, módulo não encontrado.

- [ ] **Step 3: Implementar as regras**

```ts
import type { LocalNotificationSchema } from "@capacitor/local-notifications";

export const CANAL_DESCANSO = "descanso";

// No Android os timers da página seguem com a tela apagada: o cronômetro zera junto
// com o alarme e, se cancelasse, apagaria o aviso que estava para tocar.
export function deveCancelarAviso(p: { pulou: boolean; android: boolean; oculto: boolean }): boolean {
  return p.pulou || !p.android || !p.oculto;
}

export function montarNotificacao(p: {
  id: number; titulo: string; corpo: string; quando: Date; android: boolean; exato: boolean;
}): LocalNotificationSchema {
  const base = { id: p.id, title: p.titulo, body: p.corpo };
  if (!p.android) {
    // No iOS, sem "sound" a notificação chega muda. "default" não é um arquivo do
    // pacote, e o sistema cai no som padrão.
    return { ...base, schedule: { at: p.quando }, sound: "default" };
  }
  return {
    ...base,
    // Som e vibração vêm do canal no Android.
    channelId: CANAL_DESCANSO,
    schedule: { at: p.quando, allowWhileIdle: true },
    // Com true e sem permissão, o plugin abre a configuração do sistema na hora.
    isExactNotification: p.exato,
  };
}
```

- [ ] **Step 4: Ver passar**

Run: `cd apps/web && npx tsx --test src/features/descanso/regras-aviso.test.ts`
Expected: 7 passam.

- [ ] **Step 5: Estado do alarme**

`useNotificacao.ts` completo:

```ts
import { create } from "zustand";

interface NotificacaoState {
  negada: boolean;
  alarmeAproximado: boolean;
  marcarNegada: (negada: boolean) => void;
  marcarAlarmeAproximado: (aproximado: boolean) => void;
}

// negada: sem permissão, os avisos são agendados sem erro e nunca chegam.
// alarmeAproximado: só Android; o aviso chega, mas o sistema pode atrasá-lo.
export const useNotificacao = create<NotificacaoState>((set) => ({
  negada: false,
  alarmeAproximado: false,
  marcarNegada: (negada) => set({ negada }),
  marcarAlarmeAproximado: (alarmeAproximado) => set({ alarmeAproximado }),
}));
```

- [ ] **Step 6: Canal e permissão em `notificacoes-nativas.ts`**

Imports novos:

```ts
import { ehAndroid } from "../../lib/plataforma.ts";
import { CANAL_DESCANSO, montarNotificacao } from "./regras-aviso.ts";
```

Depois das variáveis do topo:

```ts
async function podeAlarmeExato(): Promise<boolean> {
  if (!ehAndroid()) return false;
  try {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
  } catch {
    return false;
  }
}

async function reavaliarAlarmeExato(): Promise<void> {
  if (!ehAndroid()) return;
  useNotificacao.getState().marcarAlarmeAproximado(!(await podeAlarmeExato()));
}

// Som e vibração do canal ficam fixos depois de criado: para mudar, criar outro id.
async function prepararAndroid(): Promise<void> {
  if (!ehAndroid()) return;
  await LocalNotifications.createChannel({
    id: CANAL_DESCANSO,
    name: "Fim do descanso",
    description: "Avisa quando o descanso entre séries termina",
    importance: 4,
    visibility: 1,
    vibration: true,
  });
  await reavaliarAlarmeExato();
}

export async function abrirConfiguracaoAlarmeExato(): Promise<void> {
  await LocalNotifications.changeExactNotificationSetting();
  await reavaliarAlarmeExato();
}
```

Em `reavaliarPermissaoAoVoltar`, primeira linha do `try`:

```ts
    await reavaliarAlarmeExato();
```

Em `pedirPermissaoNotificacao`, primeira linha do `try`:

```ts
    await prepararAndroid();
```

Substituir `agendarDescansoNativo`:

```ts
export async function agendarDescansoNativo(id: string, atrasoSeg: number, titulo: string, corpo: string): Promise<void> {
  const quando = new Date(Date.now() + atrasoSeg * 1000);
  const exato = await podeAlarmeExato();
  await LocalNotifications.schedule({
    notifications: [montarNotificacao({ id: idParaNumero(id), titulo, corpo, quando, android: ehAndroid(), exato })],
  });
}
```

- [ ] **Step 7: Não cancelar no fim natural, em `SessaoPage.tsx`**

Imports:

```tsx
import { deveCancelarAviso } from "../features/descanso/regras-aviso.ts";
import { ehAndroid } from "../lib/plataforma.ts";
```

Em `fimDescanso`, trocar a assinatura e a linha do cancelamento:

```tsx
  function fimDescanso(pulou: boolean) {
    if (descanso) {
      if (deveCancelarAviso({ pulou, android: ehAndroid(), oculto: document.hidden })) {
        void cancelarDescanso(descanso.id).catch(() => {});
      }
```

E o uso:

```tsx
<TimerDescanso fimEm={descanso.fimEm} onFim={() => fimDescanso(false)} onPular={() => fimDescanso(true)} onAjustar={ajustarDescanso} />
```

Conferir com `grep -n "fimDescanso" apps/web/src/routes/SessaoPage.tsx` que não sobrou chamada sem argumento.

- [ ] **Step 8: Banner por plataforma**

`BannerNotificacao.tsx` completo:

```tsx
import { useState } from "react";
import { abrirConfiguracaoAlarmeExato } from "../features/descanso/notificacoes-nativas.ts";
import { useNotificacao } from "../features/descanso/useNotificacao.ts";
import { ehAndroid } from "../lib/plataforma.ts";

const CHAVE_DISPENSADO = "hercules.alarme-exato.dispensado";

function lerDispensado(): boolean {
  try { return localStorage.getItem(CHAVE_DISPENSADO) === "1"; } catch { return false; }
}

const caixa = "fixed inset-x-3 top-[calc(5rem_+_env(safe-area-inset-top))] z-[70] mx-auto max-w-md rounded-2xl bg-amber-950/95 px-4 py-3 text-amber-300 shadow-lg shadow-black/40 backdrop-blur";

// top-20 evita sobrepor o BannerAtualizacao, que fica em top-3.
export function BannerNotificacao() {
  const negada = useNotificacao((s) => s.negada);
  const aproximado = useNotificacao((s) => s.alarmeAproximado);
  const [dispensado, setDispensado] = useState(lerDispensado);

  if (negada) {
    const onde = ehAndroid()
      ? "Configurações → Apps → Hércules → Notificações"
      : "Ajustes do iOS → Hércules → Notificações";
    return (
      <div className={caixa}>
        <p className="text-sm font-semibold">Notificações desativadas</p>
        <p className="mt-1 text-xs text-amber-300/80">Os avisos de fim de descanso não vão aparecer. Ative em {onde}.</p>
      </div>
    );
  }

  if (!aproximado || dispensado) return null;

  function dispensar() {
    try { localStorage.setItem(CHAVE_DISPENSADO, "1"); } catch { /* ignora */ }
    setDispensado(true);
  }

  return (
    <div className={caixa}>
      <p className="text-sm font-semibold">O aviso de descanso pode atrasar</p>
      <p className="mt-1 text-xs text-amber-300/80">Permita "Alarmes e lembretes" para ele tocar na hora certa com a tela bloqueada.</p>
      <div className="mt-2 flex gap-4 text-sm font-semibold">
        <button type="button" onClick={() => void abrirConfiguracaoAlarmeExato().catch(() => {})}>Permitir</button>
        <button type="button" onClick={dispensar} className="text-amber-300/70">Agora não</button>
      </div>
    </div>
  );
}
```

- [ ] **Step 9: Ícone provisório da notificação**

O plugin precisa de `ic_stat_hercules`. Até a Task 12, criar `apps/web/android/app/src/main/res/drawable/ic_stat_hercules.xml`:

```xml
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#FFFFFFFF" android:pathData="M5,3h4v7h6V3h4v18h-4v-7H9v7H5z" />
</vector>
```

- [ ] **Step 10: Testar no emulador**

Rebuild e instalar como na Task 4, step 4. Conferir:

1. Android 16 sem a permissão: o banner aparece e "Permitir" abre a tela certa; voltando com ela concedida, o banner some.
2. Descanso de 20 s com a tela apagada (`$ADB shell input keyevent 26`): a notificação aparece em `$ADB shell dumpsys notification --noredact | grep -A3 com.correainfo.hercules`, no canal `descanso`.
3. Doze forçado: `$ADB shell dumpsys battery unplug && $ADB shell dumpsys deviceidle force-idle`, com um descanso agendado antes. Anotar se tocou e com que atraso. Desfazer com `$ADB shell dumpsys deviceidle unforce && $ADB shell dumpsys battery reset`.
4. Revogar a permissão e iniciar um descanso: nenhuma tela do sistema abre.

- [ ] **Step 11: Commit**

```bash
pnpm typecheck && git add apps/web && git commit -m "feat(android): aviso de descanso com canal proprio, alarme exato e sem cancelar com a tela apagada"
```

---

### Task 7: Telas "Mais" e Licenças

**Files:**
- Create: `apps/web/src/routes/LicencasPage.tsx`
- Modify: `apps/web/src/routes/MaisPage.tsx`, `apps/web/src/App.tsx`

O link atual abre `/licencas.txt` no próprio WebView, uma página sem JavaScript onde o botão voltar fica sem resposta.

- [ ] **Step 1: Página de licenças**

```tsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { telaSimples, tituloPagina } from "../lib/ui.ts";

export function LicencasPage() {
  const nav = useNavigate();
  const [texto, setTexto] = useState("Carregando...");

  useEffect(() => {
    fetch("/licencas.txt")
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setTexto)
      .catch(() => setTexto("Não foi possível carregar as licenças."));
  }, []);

  return (
    <main className={`${telaSimples} px-5 pb-10 pt-6`}>
      <button type="button" onClick={() => nav(-1)} className="text-neutral-400">← Voltar</button>
      <h1 className={`${tituloPagina} mt-4`}>Licenças</h1>
      <pre className="mt-4 whitespace-pre-wrap break-words font-sans text-sm text-neutral-300">{texto}</pre>
    </main>
  );
}
```

- [ ] **Step 2: Rota e link**

Em `App.tsx`:

```tsx
import { LicencasPage } from "./routes/LicencasPage.tsx";
```

```tsx
      <Route path="/licencas" element={<LicencasPage />} />
```

Em `MaisPage.tsx`, trocar o `<a href="/licencas.txt" ...>` por:

```tsx
        <Link to="/licencas" className="text-sm text-neutral-500 underline">Licenças</Link>
```

- [ ] **Step 3: Esconder o Web Push no app nativo**

Em `MaisPage.tsx`, importar `ehNativo` de `../lib/plataforma.ts` e envolver a `<section className="px-5 pt-6">` do cartão "Notificações" inteira:

```tsx
      {!ehNativo() && (
        <section className="px-5 pt-6">
          {/* conteúdo atual do cartão, sem alteração */}
        </section>
      )}
```

- [ ] **Step 4: Verificar e commitar**

No emulador: Mais não mostra o cartão; Licenças abre e o voltar do Android retorna para Mais. No navegador (`pnpm dev:web`): o cartão continua lá.

```bash
pnpm typecheck && git add apps/web/src && git commit -m "feat(web): licencas em pagina propria; Mais sem Web Push no app nativo"
```

---

### Task 8: Corrida com a tela apagada

**Files:**
- Create: `apps/web/src/features/corrida/segmento.ts`
- Test: `apps/web/src/features/corrida/segmento.test.ts`
- Modify: `apps/web/src/features/corrida/useRastreamento.ts`, `apps/web/android/app/src/main/res/values/strings.xml`

- [ ] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { esconderInterrompeGps } from "./segmento.ts";

test("no navegador, esconder a página para o GPS e abre segmento novo", () => {
  assert.equal(esconderInterrompeGps(false), true);
});

test("no app nativo o GPS segue com a tela apagada: não abre segmento", () => {
  assert.equal(esconderInterrompeGps(true), false);
});
```

- [ ] **Step 2: Ver falhar**

Run: `cd apps/web && npx tsx --test src/features/corrida/segmento.test.ts`
Expected: FAIL, módulo não encontrado.

- [ ] **Step 3: Implementar**

`segmento.ts`:

```ts
// Um intervalo real sem posição continua abrindo segmento pelo GAP_MS.
export function esconderInterrompeGps(nativo: boolean): boolean {
  return !nativo;
}
```

Em `useRastreamento.ts`, importar a função e trocar o ramo de `onVisibilidade`:

```ts
      if (document.hidden) {
        // próximo fix abre novo segmento, só onde o GPS de fato parou
        if (esconderInterrompeGps(Capacitor.isNativePlatform())) voltouDeBackground.current = true;
      } else {
```

- [ ] **Step 4: Ver passar**

Run: `cd apps/web && npx tsx --test src/features/corrida/segmento.test.ts`
Expected: 2 passam.

- [ ] **Step 5: Textos da notificação fixa**

Em `strings.xml`:

```xml
    <string name="capacitor_background_geolocation_notification_channel_name">Corrida em andamento</string>
    <string name="capacitor_background_geolocation_notification_icon">drawable/ic_stat_hercules</string>
    <string name="capacitor_background_geolocation_notification_color">#C2F53B</string>
```

- [ ] **Step 6: Simular 6 minutos com a tela apagada**

O corte conhecido acontece aos 5 minutos, por isso o teste passa disso. Iniciar a corrida no app, apagar a tela e rodar em segundo plano:

```bash
ADB=/c/android-sdk/platform-tools/adb.exe
$ADB shell input keyevent 26
for i in $(seq 0 119); do
  $ADB emu geo fix -43.1729 $(node -p "(-22.9068 + $i*0.00008).toFixed(6)") >/dev/null; sleep 3
done
```

São cerca de 8,9 m a cada 3 s, uns 1,06 km no total. Acender a tela e encerrar.

Expected: distância entre 1,0 e 1,1 km, trajeto em um único segmento, notificação fixa visível durante a corrida e ausente depois. Conferir com `$ADB shell dumpsys activity services com.correainfo.hercules`.

- [ ] **Step 7: Descartar e negar**

Descartar uma corrida remove a notificação fixa. Com a localização negada (`$ADB shell pm revoke com.correainfo.hercules android.permission.ACCESS_FINE_LOCATION` e o mesmo para `ACCESS_COARSE_LOCATION`), aparece "Permissão de localização negada."

- [ ] **Step 8: Commit**

```bash
pnpm typecheck && git add apps/web && git commit -m "feat(android): corrida continua em um segmento com a tela apagada"
```

---

### Task 9: Compartilhar treino

**Files:**
- Modify: `apps/web/src/lib/share.ts`, `apps/web/src/features/share/CompartilharModal.tsx`
- Test: `apps/web/src/lib/share.test.ts`

Só o Android muda; site e iOS seguem com `navigator.share`.

- [ ] **Step 1: Teste que falha**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehCancelamento, somenteBase64 } from "./share.ts";

test("somenteBase64 tira o prefixo da data URL", () => {
  assert.equal(somenteBase64("data:image/png;base64,QUJD"), "QUJD");
});

test("cancelar a folha não é erro", () => {
  assert.equal(ehCancelamento(new Error("Share canceled")), true);
  assert.equal(ehCancelamento(Object.assign(new Error("x"), { name: "AbortError" })), true);
});

test("falha de verdade é erro", () => {
  assert.equal(ehCancelamento(new Error("File not found")), false);
});
```

- [ ] **Step 2: Ver falhar**

Run: `cd apps/web && npx tsx --test src/lib/share.test.ts`
Expected: FAIL, exports inexistentes.

- [ ] **Step 3: Implementar em `share.ts`**

Imports no topo:

```ts
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { ehAndroid } from "./plataforma.ts";
```

Substituir `podeCompartilharArquivo` e `compartilharPng`, e acrescentar o resto:

```ts
export function somenteBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export function ehCancelamento(e: unknown): boolean {
  return e instanceof Error && (e.name === "AbortError" || /cancell?ed/i.test(e.message));
}

function lerBase64(file: File): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(somenteBase64(String(leitor.result)));
    leitor.onerror = () => falha(leitor.error ?? new Error("Falha ao ler a imagem."));
    leitor.readAsDataURL(file);
  });
}

// Link blob: não baixa no WebView do Android; a folha do sistema já oferece salvar.
export const podeBaixar = (): boolean => !ehAndroid();

export function podeCompartilharArquivo(file: File): boolean {
  if (ehAndroid()) return true;
  return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [file] });
}

export async function compartilharPng(file: File, title: string): Promise<void> {
  if (!ehAndroid()) {
    await navigator.share({ files: [file], title });
    return;
  }
  const { uri } = await Filesystem.writeFile({
    path: file.name, data: await lerBase64(file), directory: Directory.Cache,
  });
  await Share.share({ title, files: [uri] });
}
```

- [ ] **Step 4: Ver passar**

Run: `cd apps/web && npx tsx --test src/lib/share.test.ts`
Expected: 3 passam.

- [ ] **Step 5: Modal**

Em `CompartilharModal.tsx`, importar `ehCancelamento` e `podeBaixar`, criar o estado e a função:

```tsx
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  async function compartilhar(f: File) {
    setErroEnvio(null);
    try {
      await compartilharPng(f, titulo);
    } catch (e) {
      if (!ehCancelamento(e)) setErroEnvio("Não foi possível compartilhar a imagem.");
    }
  }
```

E os botões:

```tsx
        {erroEnvio && <p className="text-center text-sm text-red-300">{erroEnvio}</p>}
        {file && podeCompartilharArquivo(file) && (
          <button type="button" onClick={() => void compartilhar(file)} className="rounded-full bg-acento py-4 font-bold text-black">Compartilhar nos stories</button>
        )}
        {file && podeBaixar() && <button type="button" onClick={() => baixarPng(file)} className="rounded-full border border-neutral-600 py-3 font-semibold text-neutral-200">Baixar imagem</button>}
```

- [ ] **Step 6: Verificar e commitar**

No emulador: a folha abre com a imagem, cancelar não mostra erro e "Baixar imagem" não aparece.

```bash
pnpm typecheck && git add apps/web && git commit -m "feat(android): compartilha o treino pela folha do sistema"
```

---

### Task 10: Vídeos e listas sem internet

**Files:**
- Create: `apps/web/src/features/midia/midia-embarcada.ts`, `apps/web/src/services/cache-api.ts`, `apps/web/scripts/android/embarcar-midia.ts`
- Test: `apps/web/src/features/midia/midia-embarcada.test.ts`, `apps/web/src/services/cache-api.test.ts`, `apps/web/scripts/android/embarcar-midia.test.ts`
- Modify: `apps/web/src/services/api.ts`, `apps/web/src/main.tsx`

- [ ] **Step 1: Testes que falham**

`midia-embarcada.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { definirEmbarcada, estaEmbarcada, validarLista } from "./midia-embarcada.ts";

test("sem lista, nada está embarcado (site e iOS)", () => {
  assert.equal(estaEmbarcada("/exercicios-media/kit/a.mp4"), false);
});

test("só o que está na lista vem do pacote", () => {
  definirEmbarcada(["/exercicios-media/kit/a.mp4"]);
  assert.equal(estaEmbarcada("/exercicios-media/kit/a.mp4"), true);
  assert.equal(estaEmbarcada("/exercicios-media/kit/novo.mp4"), false);
  definirEmbarcada([]);
});

test("lista malformada vira vazia, e tudo vem do servidor", () => {
  assert.deepEqual(validarLista({ a: 1 }), []);
  assert.deepEqual(validarLista(["/a", 3]), ["/a"]);
});
```

`cache-api.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarComCache, type Guardador } from "./cache-api.ts";

function memoria(): Guardador & { dados: Map<string, Response> } {
  const dados = new Map<string, Response>();
  return {
    dados,
    guardar: async (u, r) => { dados.set(u, r); },
    ler: async (u) => dados.get(u)?.clone(),
  };
}
const semRede = async (): Promise<Response> => { throw new TypeError("Failed to fetch"); };

test("com rede, devolve a resposta e guarda uma cópia", async () => {
  const g = memoria();
  const r = await buscarComCache("/x", async () => new Response("novo"), g);
  assert.equal(await r.text(), "novo");
  assert.equal(await g.dados.get("/x")!.text(), "novo");
});

test("sem rede, devolve a última resposta", async () => {
  const g = memoria();
  await g.guardar("/x", new Response("antigo"));
  assert.equal(await (await buscarComCache("/x", semRede, g)).text(), "antigo");
});

test("sem rede e sem cópia, o erro de rede sobe", async () => {
  await assert.rejects(buscarComCache("/x", semRede, memoria()), TypeError);
});

test("erro do servidor não é guardado nem trocado pela cópia", async () => {
  const g = memoria();
  await g.guardar("/x", new Response("antigo"));
  const r = await buscarComCache("/x", async () => new Response("nao", { status: 401 }), g);
  assert.equal(r.status, 401);
  assert.equal(await g.dados.get("/x")!.clone().text(), "antigo");
});

test("falha ao guardar não derruba a resposta", async () => {
  const g: Guardador = { guardar: async () => { throw new Error("quota"); }, ler: async () => undefined };
  assert.equal(await (await buscarComCache("/x", async () => new Response("ok"), g)).text(), "ok");
});
```

`embarcar-midia.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { midiasDoSeed, faltando } from "./embarcar-midia.ts";

const seed = [
  { demoVideoUrl: "/exercicios-media/kit/a.mp4", thumbUrl: "/exercicios-media/kit/a_thumb.webp", demoImagens: [] },
  { demoVideoUrl: "/exercicios-media/kit/a.mp4", thumbUrl: null, demoImagens: ["/exercicios-media/b/0.jpg"] },
];

test("junta vídeo, miniatura e imagens, sem repetir", () => {
  assert.deepEqual(midiasDoSeed(seed), [
    "/exercicios-media/b/0.jpg", "/exercicios-media/kit/a.mp4", "/exercicios-media/kit/a_thumb.webp",
  ]);
});

test("aponta o que não existe na pasta", () => {
  assert.deepEqual(faltando(["/exercicios-media/a", "/exercicios-media/b"], (c) => c.endsWith("a")), ["/exercicios-media/b"]);
});

test("recusa caminho que sai da pasta de mídia", () => {
  assert.throws(() => midiasDoSeed([{ demoVideoUrl: "/exercicios-media/../x.mp4" }]), /fora da pasta/);
});
```

- [ ] **Step 2: Ver falhar**

Run: `cd apps/web && npx tsx --test src/features/midia/midia-embarcada.test.ts src/services/cache-api.test.ts scripts/android/embarcar-midia.test.ts`
Expected: FAIL, módulos não encontrados.

- [ ] **Step 3: `midia-embarcada.ts`**

```ts
// Caminhos de mídia que vieram dentro do pacote Android. O arquivo da lista é gerado
// por scripts/android/embarcar-midia.ts; no site e no iOS ele não existe.
export const ARQUIVO_LISTA = "/midia-embarcada.json";

let embarcada: ReadonlySet<string> = new Set();

export const definirEmbarcada = (caminhos: string[]): void => { embarcada = new Set(caminhos); };
export const estaEmbarcada = (caminho: string): boolean => embarcada.has(caminho);

export function validarLista(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// Falhar aqui não pode impedir o app de abrir: sem lista, a mídia vem do servidor.
export async function carregarMidiaEmbarcada(): Promise<void> {
  try {
    const r = await fetch(ARQUIVO_LISTA);
    if (r.ok) definirEmbarcada(validarLista(await r.json()));
  } catch { /* segue pelo servidor */ }
}
```

- [ ] **Step 4: `cache-api.ts`**

```ts
export interface Guardador {
  guardar: (url: string, r: Response) => Promise<void>;
  ler: (url: string) => Promise<Response | undefined>;
}

// Mesmo nome usado pelo service worker, porque limparCacheApi() apaga este cache no
// login e no logout: um usuário não pode ver a resposta guardada de outro.
const NOME = "hercules-api";

export const guardadorDoNavegador: Guardador = {
  guardar: async (url, r) => { await (await caches.open(NOME)).put(url, r); },
  ler: async (url) => (await caches.open(NOME)).match(url),
};

// Rede primeiro. A cópia só entra quando a rede falha, nunca no lugar de um erro do servidor.
export async function buscarComCache(url: string, buscar: () => Promise<Response>, g: Guardador): Promise<Response> {
  let resposta: Response;
  try {
    resposta = await buscar();
  } catch (e) {
    const copia = await g.ler(url).catch(() => undefined);
    if (copia) return copia;
    throw e;
  }
  if (resposta.ok) await g.guardar(url, resposta.clone()).catch(() => {});
  return resposta;
}
```

- [ ] **Step 5: Ligar em `api.ts`**

Imports:

```ts
import { ehAndroid } from "../lib/plataforma.ts";
import { estaEmbarcada } from "../features/midia/midia-embarcada.ts";
import { buscarComCache, guardadorDoNavegador } from "./cache-api.ts";
```

`urlMidia`:

```ts
export function urlMidia(caminho: string): string {
  // Veio no pacote Android: o caminho relativo abre o arquivo local.
  if (estaEmbarcada(caminho)) return caminho;
  return prefixarMidia(BASE, caminho);
}
```

Em `apiFetch`, trocar a linha do `fetch`:

```ts
  const metodo = opts.method ?? "GET";
  const url = `${BASE}${caminho}`;
  const buscar = (): Promise<Response> => fetch(url, { method: metodo, headers, body: corpo });
  // No site quem guarda os GET é o service worker, que não existe no app nativo.
  // /auth/check fica de fora: offline ele tem de falhar, e o app usa a sessão local.
  const guardavel = ehAndroid() && metodo === "GET" && caminho !== "/api/v1/auth/check";
  const res = guardavel ? await buscarComCache(url, buscar, guardadorDoNavegador) : await buscar();
```

- [ ] **Step 6: Carregar a lista antes de desenhar, em `main.tsx`**

Importar `carregarMidiaEmbarcada` e envolver o render:

```tsx
const raiz = createRoot(rootEl);
const desenhar = (): void => {
  raiz.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthGate>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthGate>
      </QueryClientProvider>
    </StrictMode>,
  );
};

if (ehAndroid()) void carregarMidiaEmbarcada().then(desenhar);
else desenhar();
```

- [ ] **Step 7: `embarcar-midia.ts`**

```ts
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PREFIXO = "/exercicios-media/";

interface ItemSeed { demoVideoUrl?: string | null; thumbUrl?: string | null; demoImagens?: string[] }

export function midiasDoSeed(seed: ItemSeed[]): string[] {
  const todas = new Set<string>();
  for (const ex of seed) {
    for (const c of [ex.demoVideoUrl, ex.thumbUrl, ...(ex.demoImagens ?? [])]) {
      if (!c) continue;
      if (!c.startsWith(PREFIXO) || c.split("/").includes("..")) throw new Error(`Caminho fora da pasta de mídia: ${c}`);
      todas.add(c);
    }
  }
  return [...todas].sort();
}

export const faltando = (caminhos: string[], existe: (c: string) => boolean): string[] => caminhos.filter((c) => !existe(c));

export function embarcar(origem: string, destinoPublico: string, seedPath: string): number {
  const caminhos = midiasDoSeed(JSON.parse(readFileSync(seedPath, "utf8")) as ItemSeed[]);
  const naOrigem = (c: string): string => join(origem, c.slice(PREFIXO.length));
  const faltam = faltando(caminhos, (c) => existsSync(naOrigem(c)));
  if (faltam.length > 0) {
    throw new Error(`Faltam ${faltam.length} arquivos de mídia em ${origem}. Primeiros: ${faltam.slice(0, 5).join(", ")}`);
  }
  for (const c of caminhos) {
    const destino = join(destinoPublico, c.slice(1));
    mkdirSync(dirname(destino), { recursive: true });
    copyFileSync(naOrigem(c), destino);
  }
  writeFileSync(join(destinoPublico, "midia-embarcada.json"), JSON.stringify(caminhos));
  return caminhos.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const n = embarcar(
    process.env.HERCULES_MIDIA_DIR ?? "C:/Cerberus/data/hercules/exercicios-media",
    join(web, "android/app/src/main/assets/public"),
    resolve(web, "../api/seeds/exercicios.seed.json"),
  );
  console.log(`Mídia embarcada: ${n} arquivos.`);
}
```

- [ ] **Step 8: Ver passar**

Run: o mesmo comando do Step 2, mais `npx tsx --test src/services/api.test.ts`.
Expected: 11 novos passam e os de `api.test.ts` continuam passando.

- [ ] **Step 9: Testar em modo avião**

```bash
cd apps/web && VITE_API_URL=http://localhost:3001 pnpm build && npx cap sync android && npx tsx scripts/android/embarcar-midia.ts
(cd android && ./gradlew.bat installDebug)
```

Expected: `Mídia embarcada: 1360 arquivos.` `git status` não mostra mídia.

Com a API no ar, abrir Fichas, Explorar e um exercício. Depois cortar tudo: `$ADB shell cmd connectivity airplane-mode enable` e `$ADB reverse --remove-all`. Fechar e reabrir o app.

Expected: a lista de exercícios abre com miniaturas, e o vídeo de um exercício já visitado toca em loop por pelo menos 3 voltas. Sair da conta e entrar com outra não mostra dados da primeira. Desfazer com `airplane-mode disable` e `reverse tcp:3001 tcp:3001`.

- [ ] **Step 10: Commit**

```bash
pnpm typecheck && git add apps/web && git commit -m "feat(android): videos dentro do app e listas disponiveis sem internet"
```

---

### Task 11: Script de build e assinatura

**Files:**
- Create: `apps/web/scripts/android/build.ts`
- Modify: `apps/web/android/app/build.gradle`, `apps/web/package.json`

- [ ] **Step 1: Gerar a keystore, se não existir**

A senha nunca aparece no terminal. Em Git Bash:

```bash
cd /c/Cerberus/.secrets
if [ -e hercules-android.keystore ] || [ -e hercules-android-keystore.properties ]; then echo "JA EXISTE, NAO MEXER"; else
  SENHA=$(node -p "require('crypto').randomBytes(24).toString('base64url')")
  export SENHA
  /c/Users/angel/.jdks/hercules-21/jdk-21*/bin/keytool -genkeypair -storetype PKCS12 -keystore hercules-android.keystore \
    -alias hercules -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=Correa Info, C=BR" -storepass:env SENHA -keypass:env SENHA
  printf 'storeFile=C:/Cerberus/.secrets/hercules-android.keystore\nstorePassword=%s\nkeyAlias=hercules\nkeyPassword=%s\n' "$SENHA" "$SENHA" > hercules-android-keystore.properties
  unset SENHA
fi
ls hercules-android*
```

- [ ] **Step 2: Assinatura no Gradle**

Em `android/app/build.gradle`, antes de `android {`:

```groovy
def arquivoAssinatura = file(System.getenv('HERCULES_KEYSTORE_PROPS') ?: 'C:/Cerberus/.secrets/hercules-android-keystore.properties')
def assinatura = new Properties()
if (arquivoAssinatura.exists()) {
    arquivoAssinatura.withInputStream { assinatura.load(it) }
}
gradle.taskGraph.whenReady { grafo ->
    if (!arquivoAssinatura.exists() && grafo.allTasks.any { it.name in ['assembleRelease', 'bundleRelease'] }) {
        throw new GradleException("Release sem assinatura: arquivo não encontrado em ${arquivoAssinatura}")
    }
}
```

Dentro de `android {`, antes de `buildTypes`:

```groovy
    signingConfigs {
        release {
            if (arquivoAssinatura.exists()) {
                storeFile file(assinatura['storeFile'])
                storePassword assinatura['storePassword']
                keyAlias assinatura['keyAlias']
                keyPassword assinatura['keyPassword']
            }
        }
    }
```

E em `buildTypes.release`: `signingConfig signingConfigs.release`.

- [ ] **Step 3: `build.ts`**

```ts
// Uso: VITE_API_URL=... pnpm android:build <assembleDebug|installDebug|assembleRelease|bundleRelease>
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { embarcar } from "./embarcar-midia.ts";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TAREFAS = ["assembleDebug", "installDebug", "assembleRelease", "bundleRelease"];
const tarefa = process.argv[2] ?? "";
if (!TAREFAS.includes(tarefa)) throw new Error(`Tarefa inválida. Use: ${TAREFAS.join(", ")}`);

const api = process.env.VITE_API_URL;
if (!api) throw new Error("Defina VITE_API_URL: sem ela o app chama a si mesmo.");
if (tarefa.endsWith("Release") && !api.startsWith("https://")) throw new Error("Release exige VITE_API_URL com https.");

function acharJdk21(): string {
  const base = "C:/Users/angel/.jdks/hercules-21";
  const pasta = existsSync(base) ? readdirSync(base).find((n) => n.startsWith("jdk-21")) : undefined;
  if (!pasta) throw new Error(`JDK 21 não encontrado em ${base}.`);
  return join(base, pasta);
}

const env = {
  ...process.env,
  JAVA_HOME: process.env.HERCULES_JDK21 ?? acharJdk21(),
  ANDROID_HOME: process.env.ANDROID_HOME ?? "C:/android-sdk",
};

function rodar(comando: string, cwd: string): void {
  const r = spawnSync(comando, { cwd, env, stdio: "inherit", shell: true });
  if (r.status !== 0) throw new Error(`Falhou (${r.status}): ${comando}`);
}

rodar("pnpm build", web);
// O sync recria assets/public, então a mídia entra sempre depois dele.
rodar("npx cap sync android", web);
const n = embarcar(
  process.env.HERCULES_MIDIA_DIR ?? "C:/Cerberus/data/hercules/exercicios-media",
  join(web, "android/app/src/main/assets/public"),
  resolve(web, "../api/seeds/exercicios.seed.json"),
);
console.log(`Mídia embarcada: ${n} arquivos.`);
const android = join(web, "android");
rodar(`"${join(android, "gradlew.bat")}" ${tarefa}`, android);
```

Em `package.json`, scripts: `"android:build": "tsx scripts/android/build.ts"`.

- [ ] **Step 4: Testar as travas e o release**

```bash
cd apps/web
pnpm android:build assembleRelease; echo "sem API: $?"
VITE_API_URL=http://localhost:3001 pnpm android:build assembleRelease; echo "http: $?"
VITE_API_URL=https://hercules.correainfo.com.br pnpm android:build assembleRelease
(cd android && HERCULES_KEYSTORE_PROPS=C:/nao-existe JAVA_HOME=$(cygpath -m /c/Users/angel/.jdks/hercules-21/jdk-21*) ANDROID_HOME=C:/android-sdk ./gradlew.bat assembleRelease); echo "sem chave: $?"
```

Expected: os casos "sem API", "http" e "sem chave" falham com a mensagem própria; o terceiro gera `app-release.apk`.

- [ ] **Step 5: Conferir assinatura e tamanho**

```bash
APK=apps/web/android/app/build/outputs/apk/release/app-release.apk
JAVA_HOME=$(cygpath -m /c/Users/angel/.jdks/hercules-21/jdk-21*) /c/android-sdk/build-tools/35.0.0/apksigner.bat verify --print-certs $APK
ls -lh $APK
```

Expected: assinado por `CN=Correa Info`, tamanho perto de 70 MB.

- [ ] **Step 6: Commit**

```bash
git status --short | grep -iE "keystore|\.properties"; git add apps/web && git commit -m "build(android): script unico de build e assinatura com chave fora do repo"
```

Expected: o `grep` só pode mostrar arquivos do Gradle (`gradle.properties`, `gradle-wrapper.properties`), nunca a chave.

---

### Task 12: Ícone e splash

**Files:**
- Create: `apps/web/scripts/android/gerar-icones.py`
- Modify: `apps/web/android/app/src/main/res/` (mipmaps, `drawable*`, `values/`)
- Delete: `apps/web/android/app/src/main/res/drawable/ic_stat_hercules.xml`

- [ ] **Step 1: Script**

Fonte: `AppIcon-512@2x.png` (1024x1024, símbolo verde sobre azul-marinho). O símbolo é recortado pela cor.

```python
"""Gera icones e splash do Android a partir do logo do iOS. Uso: python gerar-icones.py"""
from pathlib import Path
from PIL import Image

WEB = Path(__file__).resolve().parents[2]
FONTE = WEB / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
RES = WEB / "android/app/src/main/res"
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

logo = Image.open(FONTE).convert("RGB")
FUNDO = logo.getpixel((20, 20))
# O verde do simbolo tem G alto (>150) e o fundo tem G baixo (<30): G vira transparencia.
alfa = logo.getchannel("G").point(lambda g: max(0, min(255, round((g - 40) * 255 / 110))))
simbolo = logo.convert("RGBA")
simbolo.putalpha(alfa)
simbolo = simbolo.crop(alfa.point(lambda a: 255 if a > 128 else 0).getbbox())


def centrado(lado, fracao, cor=None, fundo=(0, 0, 0, 0)):
    """Simbolo no centro de um quadrado; o maior lado ocupa `fracao`."""
    f = lado * fracao / max(simbolo.size)
    s = simbolo.resize((round(simbolo.width * f), round(simbolo.height * f)), Image.LANCZOS)
    if cor:
        chapado = Image.new("RGBA", s.size, cor + (0,))
        chapado.putalpha(s.getchannel("A"))
        s = chapado
    tela = Image.new("RGBA", (lado, lado), fundo)
    tela.alpha_composite(s, ((lado - s.width) // 2, (lado - s.height) // 2))
    return tela


def salvar(img, *partes):
    p = RES.joinpath(*partes)
    p.parent.mkdir(parents=True, exist_ok=True)
    img.save(p)


for nome, d in DENS.items():
    # Adaptativo: 108dp, com a area segura num circulo de 66dp.
    salvar(centrado(round(108 * d), 0.46), f"mipmap-{nome}", "ic_launcher_foreground.png")
    salvar(centrado(round(108 * d), 0.46, (255, 255, 255)), f"mipmap-{nome}", "ic_launcher_monochrome.png")
    for arq in ("ic_launcher.png", "ic_launcher_round.png"):
        salvar(centrado(round(48 * d), 0.62, fundo=FUNDO + (255,)), f"mipmap-{nome}", arq)
    salvar(centrado(round(24 * d), 0.92, (255, 255, 255)), f"drawable-{nome}", "ic_stat_hercules.png")
    salvar(centrado(round(288 * d), 0.42), f"drawable-{nome}", "splash_icone.png")

print("fundo: #%02X%02X%02X" % FUNDO)
```

- [ ] **Step 2: Rodar e remover o provisório**

```bash
rm apps/web/android/app/src/main/res/drawable/ic_stat_hercules.xml
python apps/web/scripts/android/gerar-icones.py
```

Expected: `fundo: #02122C`, a cor usada abaixo.

- [ ] **Step 3: XML do ícone e do splash**

`values/ic_launcher_background.xml`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#02122C</color>
</resources>
```

`mipmap-anydpi-v26/ic_launcher.xml` e `ic_launcher_round.xml`, iguais:

```xml
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
```

Em `values/styles.xml`, o tema de abertura:

```xml
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">@color/ic_launcher_background</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_icone</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
```

Remover os `splash.png` do modelo (gerados pelo `cap add`), depois de confirmar que nada os usa:

```bash
grep -rn "drawable/splash\"" apps/web/android/app/src/main/res; find apps/web/android/app/src/main/res -name "splash.png" -delete
```

- [ ] **Step 4: Ver no emulador**

Build com `pnpm android:build installDebug`. Capturar a gaveta de apps, a abertura e uma notificação de descanso.

Expected: logo do Hércules sem corte no ícone redondo, na abertura e na notificação (silhueta branca legível). Mostrar as três capturas ao Angelo.

- [ ] **Step 5: Commit**

```bash
git add -A apps/web/android apps/web/scripts && git commit -m "feat(android): icone adaptativo, icone de notificacao e abertura com o logo"
```

---

### Task 13: Liberar o app na API de produção

**PARAR e pedir o "sim" do Angelo.** Muda o `.env` da VPS e reinicia o Hércules, com alguns segundos fora do ar.

- [ ] **Step 1: Conferir o estado atual, só a linha necessária**

```bash
ssh -i /c/Cerberus/.secrets/berim_vps_root_ed25519 -p 22022 root@108.174.145.225 \
  'systemctl show hercules-app -p EnvironmentFiles -p WorkingDirectory; grep -rl --include=.env "^CORS_ORIGIN=" /opt/hercules | while read f; do echo "$f"; grep "^CORS_ORIGIN=" "$f"; done'
```

Expected: um único arquivo, com `https://hercules.correainfo.com.br,capacitor://localhost`.

- [ ] **Step 2: Backup, alteração e restart**

Trocar `ARQ` pelo caminho mostrado no Step 1:

```bash
ssh -i /c/Cerberus/.secrets/berim_vps_root_ed25519 -p 22022 root@108.174.145.225 'set -e; ARQ=/opt/hercules/app/apps/api/.env
cp -p "$ARQ" "$ARQ.bak-2026-12-android"
grep -q "^CORS_ORIGIN=.*https://localhost\(,\|$\)" "$ARQ" || sed -i "s#^CORS_ORIGIN=.*#&,https://localhost#" "$ARQ"
grep "^CORS_ORIGIN=" "$ARQ"; systemctl restart hercules-app; sleep 3; systemctl is-active hercules-app'
```

Se o valor estiver entre aspas, ajustar o `sed` para inserir antes da aspa final.

- [ ] **Step 3: Verificar as três origens e uma estranha**

```bash
for o in https://localhost capacitor://localhost https://hercules.correainfo.com.br https://exemplo.com; do
  echo "$o -> $(curl -s -m 15 -X OPTIONS https://hercules.correainfo.com.br/api/v1/sessoes/x -H "Origin: $o" -H 'Access-Control-Request-Method: DELETE' -D - -o /dev/null | grep -i '^access-control-allow-origin' | tr -d '\r')"
done
curl -s -m 15 -o /dev/null -w "site: %{http_code}\n" https://hercules.correainfo.com.br/
```

Expected: as três primeiras devolvem a própria origem, `exemplo.com` não devolve nada, e o site responde 200.

- [ ] **Step 4: Registrar no vault**

Atualizar a linha do `CORS_ORIGIN` em `RUNBOOK_DEPLOY.md` do Hércules com a origem nova e a data.

---

### Task 14: Regressão e pacote para o aparelho

- [ ] **Step 1: Todas as checagens, em paralelo**

```bash
pnpm typecheck &
(cd apps/web && npx tsx --test "src/**/*.test.ts" "scripts/android/*.test.ts") &
(cd packages/shared && node ../../apps/web/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts") &
(cd apps/web && for t in fila timer proxima auth-offline sessao-local; do pnpm test:$t || exit 1; done) &
wait
```

Os smokes da API usam o mesmo banco local, então rodam em sequência, com `DATABASE_URL` definido como na Task 4:

```bash
cd apps/api && for s in auth isolamento exercicios rotinas sessao corrida descanso; do npx tsx scripts/smoke-$s.ts || echo "FALHOU: $s"; done
```

- [ ] **Step 2: Site no navegador**

`pnpm dev:web` com a API local e `CORS_ORIGIN=http://localhost:5173`: login, vídeo, treino completo, pular e terminar descanso, compartilhar, Mais (cartão de notificações presente), Licenças. Conferir que o build do site não contém `midia-embarcada.json` nem vídeo: `ls apps/web/dist`.

- [ ] **Step 3: Build do iOS no Codemagic**

Depende de push da branch: **pedir o "sim" do Angelo**. Disparar o workflow `Hercules iOS (unsigned, AltStore sideload)`, trocando a branch para `feat/app-android`.

Expected: build verde. Isso prova a compilação com as versões novas, não o funcionamento no iPhone.

- [ ] **Step 4: Gerar os pacotes**

```bash
cd apps/web
VITE_API_URL=https://hercules.correainfo.com.br pnpm android:build assembleRelease
VITE_API_URL=https://hercules.correainfo.com.br pnpm android:build bundleRelease
```

Instalar o `.apk` no emulador (desinstalar o debug antes, a assinatura é outra) e o Angelo entra com a conta real.

- [ ] **Step 5: Lembrar o Angelo da cópia da chave**

`hercules-android.keystore` e `hercules-android-keystore.properties` precisam de cópia fora desta máquina antes da etapa 4.

---

### Task 15: Validação em aparelho físico

**Bloqueada até o Angelo arrumar o telefone.** A etapa 1 não fecha sem ela.

- [ ] **Step 1: Instalar o `.apk` de release** e anotar marca, modelo e versão do Android.
- [ ] **Step 2: 5 descansos seguidos** com a tela bloqueada, sem tocar no telefone entre o bloqueio e o aviso. Anotar som, vibração e atraso de cada um. Se algum falhar, repetir com o app liberado da economia de bateria e registrar a diferença.
- [ ] **Step 3: Corrida real de pelo menos 20 minutos** com a tela apagada. Conferir trajeto contínuo e distância contra outro app ou percurso conhecido. Com buracos, seguir o plano B da spec.
- [ ] **Step 4: Treino completo,** com peso e repetições conferidos no site depois.
- [ ] **Step 5: Vídeo em modo avião.**
- [ ] **Step 6: Registrar no vault** (README, ADR e BUGS_PENDENCIAS) o resultado medido, inclusive o que falhou.
- [ ] **Step 7: Merge no `master`,** só com o "sim" do Angelo. O deploy do site é outra aprovação e leva a correção do botão Descartar e a página de Licenças.
