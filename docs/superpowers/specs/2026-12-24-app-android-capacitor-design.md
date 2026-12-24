# App Android via Capacitor (etapa 1 de 4 rumo à Play Store): Design

> Desenho e spec aprovados pelo Angelo em 2026-12-24, com os vídeos dentro do app (item 8).

## Objetivo

Ter o Hércules instalado num Android físico, com login, treino, corrida com a tela apagada, aviso de descanso e compartilhamento funcionando, a partir do mesmo código React do site e do iOS.

É a primeira de quatro etapas, cada uma com spec própria:

1. **App Android** (esta).
2. **Conta pública:** cadastro, recuperação de senha, exclusão de conta, privacidade, fichas iniciais.
3. **Cobrança:** Google Play Billing, grátis com limite e assinatura.
4. **Loja:** ficha, declarações, teste fechado com 12 testadores por 14 dias, pedido de produção. Começa quando 1 e 2 estiverem prontas, em paralelo com a 3.

## Fora de escopo

- Tudo das etapas 2 a 4, inclusive envio de qualquer pacote ao Play Console.
- Vídeo offline no iPhone e no site: só o app Android leva os vídeos dentro.
- Validações pendentes no iPhone. O merge leva o código iOS para a mesma base, mas elas seguem abertas e não bloqueiam esta etapa.
- Mudança de comportamento no PWA além do que já está na branch do iOS (item 1).

## Abordagem

Capacitor, não TWA. O TWA do BerinFit empacota o site e herdaria a limitação da corrida: o GPS do navegador para com a tela apagada. A branch `feat/app-ios-capacitor` já tem a camada nativa de login, GPS e notificação.

## 1. Base de código

- Branch `feat/app-android`, criada do `master` (`6c7d350`), recebe o merge de `feat/app-ios-capacitor` (`3d7c0eb`).
- Conflitos medidos com `git merge-tree`:
  - `DemoImagens.tsx`: apagado no `master`, alterado na branch. Fica apagado; o `urlMidia` e o índice com módulo passam para o `DemoMidia.tsx`.
  - `ExerciciosPage.tsx` e `SessaoPage.tsx`: manter `DemoMidia` e `loading="lazy"` do `master`, com o `urlMidia` da branch.
- **Atenção além dos conflitos:** `demoVideoUrl` nasceu no `master` depois da branch, então nenhum merge aplica `urlMidia` nele. Sem isso, o vídeo não abre no app nativo. Conferir todo uso de `thumbUrl`, `demoImagens` e `demoVideoUrl`.
- O merge também leva ao PWA a correção do botão Descartar, que hoje sai da tela mesmo quando a operação falha.
- A branch só entra no `master` após a validação em aparelho. Depois disso, qualquer deploy leva essas mudanças ao site.

## 2. Projeto Android

- `apps/web/android`, gerado por `cap add android` e versionado.
- `appId` `com.correainfo.hercules`, nome "Hércules". O identificador é definitivo após o primeiro envio à Play.
- `minSdk` 24 e `compileSdk`/`targetSdk` 36, os padrões do Capacitor 8.
- JDK 21, exigido pelo Capacitor 8 (`JavaVersion.VERSION_21`), instalado ao lado do 17. O `JAVA_HOME` global continua no 17, usado pelo BerinFit; o build do Hércules aponta para o 21 só no próprio processo.
- SDK reaproveitado de `C:\Users\angel\.bubblewrap\android_sdk` (já tem `android-36`), via `local.properties`, fora do Git.
- `VITE_API_URL=https://hercules.correainfo.com.br` no build, como no `codemagic.yaml`. Sem ela, o app chama a si mesmo. O script de build falha se a variável não estiver definida.
- Ícone e splash com o logo real, incluindo ícone adaptativo e ícone monocromático de notificação.
- `android:allowBackup="false"`: o token de sessão fica no `localStorage` e não deve ir para o backup do Google.

## 3. Login e API

- O app Android usa a origem `https://localhost`. Testado em 24/12 contra produção: o preflight responde sem `Access-Control-Allow-Origin`, ou seja, a origem está bloqueada.
- Incluir `https://localhost` em `CORS_ORIGIN` no `.env` da VPS, mantendo os valores atuais, e reiniciar `hercules-app`. **É mudança em produção: exige confirmação do Angelo na hora.**
- Não há mudança de código na API: o login por `Authorization: Bearer` já existe.
- Verificação: `curl -X OPTIONS` com `Origin: https://localhost` devolve a origem; com `capacitor://localhost` e com o domínio do site, continua devolvendo.

## 4. Corrida com a tela apagada

- `@capacitor-community/background-geolocation` **1.3.2**, a última da linha 1.x no npm em 24/12, fixada sem `^`. O changelog atribui o suporte ao Capacitor 8 à 1.2.27, que não está publicada no npm; a branch do iOS declara `^1.2.26`. A 2.x exige Capacitor 9 e não serve.
- O serviço do plugin vem com `android:exported="true"`. O manifesto do app sobrescreve para `false`: nenhum outro app precisa iniciar o rastreamento.
- `android.useLegacyBridge: true` em `capacitor.config.ts`. O README do plugin avisa que, sem isso, as posições param após 5 minutos em segundo plano.
- O serviço em primeiro plano mostra a notificação fixa "Rastreando sua corrida" e termina ao finalizar ou descartar a corrida.
- Permissão de localização só "durante o uso". `ACCESS_BACKGROUND_LOCATION` não é declarada; conferir no manifesto final do build.
- A gravação da corrida continua local até o fim. `useRastreamento.ts` guarda os pontos no `localStorage`, então a limitação de rede do WebView em segundo plano não afeta o trajeto.
- **Plano B:** se o trajeto tiver buracos no aparelho real, trocar por `@capgo/background-geolocation` 8.6.5 (compatível com Capacitor 8, licença MPL-2.0), atrás do mesmo `gps-nativo.ts`. A API é diferente (`start`/`stop` no lugar de `addWatcher`/`removeWatcher`), e ele também pede `useLegacyBridge`.

## 5. Aviso de descanso

- `@capacitor/local-notifications` 8.x, já usado na branch.
- Canal próprio `descanso`, importância alta, som e vibração, criado no início do app. No Android, som e vibração pertencem ao canal e não mudam por código depois de criado.
- `allowWhileIdle: true` no agendamento, para tocar com o aparelho em Doze.
- **Alarme exato:** `SCHEDULE_EXACT_ALARM`, que o plugin já declara. Do Android 14 em diante, ela vem negada em instalação nova. O app consulta `checkExactNotificationSetting()`; se negada, explica o motivo e oferece `changeExactNotificationSetting()`. Recusada, o aviso continua, só que pode atrasar.
- `USE_EXACT_ALARM` não será usada: a Play a restringe a apps cuja função central é alarme ou calendário.
- **Limite do sistema:** em Doze, `allowWhileIdle` dispara no máximo uma vez a cada 9 minutos por app. Durante o treino o usuário acende a tela entre as séries, o que tira o aparelho do Doze, mas isso é suposição até o teste das 5 repetições.
- O banner de permissão negada precisa de texto próprio para Android, sem citar os Ajustes do iPhone.

## 6. Compartilhar treino

- O site usa `navigator.share` e, para baixar, um link `blob:`. Nenhum dos dois é confiável no WebView do Android.
- No Android, `lib/share.ts` grava o PNG no cache com `@capacitor/filesystem` e abre a folha do sistema com `@capacitor/share`. O botão "Baixar imagem" some no Android, porque a folha já oferece salvar.
- A escolha entre web e nativo fica em `lib/share.ts`; o modal só pergunta o que está disponível.

## 7. Assinatura

- Keystore própria do Hércules, em `C:\Cerberus\.secrets\`, com a senha em arquivo ao lado, fora do Git e do vault. Nunca reutilizar a do BerinFit.
- O Angelo guarda cópia da keystore e da senha fora desta máquina **antes** do primeiro envio à Play.
- `build.gradle` lê caminho e senha de arquivo fora do repo. Sem o arquivo, o build de release falha com mensagem clara.
- Saída: `.apk` assinado para teste direto e `.aab` para a etapa 4. O app baixado pela Play terá outra assinatura, então será preciso desinstalar o de teste antes.

## 8. Vídeos dentro do app

- Os 680 MP4 (58,0 MB) e as 680 miniaturas WebP (2,4 MB) de `exercicios-media/kit/`, medidos na VPS em 24/12, vão dentro do pacote. O download cresce cerca de 60 MB.
- **Só no Android.** Os arquivos são copiados para os assets do projeto Android depois do `cap sync`, não para o `dist`. Assim o site e o `.ipa` não crescem.
- **Fora do Git.** Um script de build copia a mídia de uma pasta local e gera a lista do que foi embarcado. A pasta de destino entra no `.gitignore`.
- O build falha se faltar algum arquivo de mídia citado no seed, para o app não sair incompleto sem aviso.
- **Escolha da origem, em `urlMidia`:** no Android, arquivo que está na lista abre do pacote; qualquer outro vem do servidor. Site e iOS não consultam a lista.
- **Troca de vídeo:** arquivo embarcado é identificado pelo caminho. Vídeo trocado no servidor com o mesmo nome continuaria antigo no app até a próxima atualização; por isso, mídia trocada ganha nome novo.
- `licencas.txt` já acompanha o app pelo `dist`. Conferir que o link em Mais abre no Android.

## Erros

| Situação | Comportamento |
|---|---|
| Localização negada | Mensagem atual de permissão negada; a corrida não começa |
| Notificação negada | Banner de permissão; o cronômetro na tela continua |
| Alarme exato negado | Aviso único com atalho para a configuração; segue com alarme aproximado |
| Compartilhamento cancelado | Nada acontece |
| Compartilhamento falhou | Mensagem no modal |
| Sem rede | Listas já abertas antes aparecem da última resposta guardada, como no site; vídeo e miniatura do pacote tocam, os mais novos que o pacote não |

## Testes

**Automatizados:** suítes existentes e typecheck após o merge, mais testes novos para a origem da mídia (pacote, servidor, site), a escolha web/nativo do compartilhamento e a decisão de alarme exato.

**Emulador:** abrir, entrar, listar exercícios, tocar vídeo em modo avião, treinar, descartar, compartilhar, botão voltar, permissões negadas.

**Aparelho físico (critério de saída):**

1. 5 descansos seguidos com a tela bloqueada, com som e vibração. Anotar o atraso de cada um.
2. Uma corrida real de pelo menos 20 minutos com a tela apagada, sem buracos no trajeto. Os 20 minutos passam com folga do corte de 5 minutos descrito no item 4.
3. Um treino completo, com peso e repetições conferidos no servidor.

**Regressão:** site no navegador com login, treino, descanso e compartilhamento iguais aos de hoje, e build do iOS no Codemagic ainda passando.

## Riscos

- **Fabricante encerra o app em segundo plano**, comum em Samsung e Xiaomi. O teste vale para o aparelho usado, não para todos. O Angelo ainda vai arrumar o aparelho; até lá o trabalho segue no emulador.
- **Emulador não prova** GPS real nem economia de bateria. Sem aparelho físico, a etapa não fecha.
- **`useLegacyBridge` também vale para os outros plugins.** Notificação e compartilhamento são testados com ela ligada.

## Ordem de execução

1. Merge e correção das URLs de mídia, com testes.
2. Projeto Android abrindo no emulador até a tela de login.
3. Login no emulador contra a API local, sem tocar em produção.
4. Aviso de descanso.
5. Corrida.
6. Compartilhamento.
7. Vídeos dentro do app e listas sem internet.
8. Keystore, `.apk` assinado, ícone e splash.
9. `CORS_ORIGIN` na VPS (com confirmação).
10. Validação no aparelho e merge no `master`.
