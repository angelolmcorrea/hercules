# App iOS via Capacitor (GPS em background + aviso de descanso local) — Design

> Spec fechada em 2026-08-15.

## Objetivo

Hoje o Hércules é só PWA. Duas limitações conscientes registradas no [[../../02_CLIENTES/PROJETOS_PARTICULARES/PRODUTOS/04_HERCULES/DESIGN_V1|DESIGN_V1]] §2 (corrida só com tela acesa; aviso de descanso depende de push do servidor) ficam resolvidas com um embrulho nativo (Capacitor) rodando só no iPhone do Angelo, instalado por fora da App Store via AltStore/AltServer — sem conta Apple Developer paga (US$99/ano) e sem gastar em plugin comercial.

Motivo de trocar o aviso de descanso: o mecanismo atual (`agendarDescanso` em `SessaoPage.tsx` → push agendado no servidor) tem dois problemas reportados — falha de entrega intermitente e som/vibração inadequados no Web Push do Safari. Notificação local agendada no aparelho elimina o round-trip servidor→APNs que causa os dois.

## Fora de escopo

- Live Activity / Dynamic Island com contagem regressiva ao vivo na tela bloqueada — fica pra outra rodada.
- Distribuição via TestFlight ou App Store.
- Qualquer mudança na experiência PWA/web — quem acessa pelo navegador continua exatamente como hoje (push do servidor, `navigator.geolocation` de foreground). O `apps/api` de push não é alterado.

## Arquitetura

Capacitor entra **dentro de `apps/web`** (não como pacote novo no monorepo) — `capacitor.config.ts` na raiz do pacote, `webDir: './dist'` (o build Vite já existente), pasta `ios/` com o projeto Xcode gerado por `cap add ios`.

- `Info.plist` do projeto `ios/`: `NSLocationAlwaysAndWhenInUseUsageDescription` + `NSLocationWhenInUseUsageDescription` + `UIBackgroundModes: [location]`.
- Camada de adaptação no código React existente: `Capacitor.isNativePlatform()` decide em runtime qual implementação usar. Mesma build serve o PWA web e o app nativo — sem branch de build separado.
- `apps/web/src/features/corrida/gps-nativo.ts` (novo) — implementa o mesmo contrato de callback que `useRastreamento.ts` já espera do `navigator.geolocation.watchPosition`, usando `@capacitor-community/background-geolocation` (plugin comunitário, gratuito) por baixo.
- `apps/web/src/features/descanso/notificacoes-nativas.ts` (novo) — expõe `agendar`/`cancelar` com a mesma assinatura de `descanso.api.ts`, usando `@capacitor/local-notifications`.

## Comportamento — GPS em background (Corrida)

1. `useRastreamento` checa `Capacitor.isNativePlatform()` ao montar.
2. **Nativo:** registra o watcher via `gps-nativo.ts` (background-geolocation) em vez de `navigator.geolocation.watchPosition`. O plugin roda em Swift por baixo do WebView — continua entregando fixes com a tela bloqueada porque quem mantém o processo vivo é o `UIBackgroundModes: location` do iOS, não o JS.
3. Cada fix chega no mesmo formato que `onPos` já espera (`lat/lng/accuracy/altitude/tMs`) — toda a lógica de filtragem existente (`MAX_ACCURACY_M`, `MIN_DESLOCAMENTO_M`, `MAX_VELOCIDADE_MS`, cálculo de distância, beep de km) continua igual, sem duplicar.
4. A lógica de "novo segmento por gap de tela bloqueada" (`GAP_MS`, linha 30) permanece no código intacta — no caso nativo simplesmente não deve mais disparar na prática (GPS não pausa), mas continua servindo o caso web.
5. **Web:** comportamento inalterado.

Permissão: primeiro uso da Corrida no app nativo pede "Ao Usar o App" (exigência da Apple, não dá pra pular direto pra "Sempre"), depois oferece upgrade pra "Sempre" — nível necessário pra GPS com tela bloqueada/app fechado.

## Comportamento — aviso de descanso

1. `iniciarDescanso`/`ajustarDescanso` em `SessaoPage.tsx` calculam `fimEm` exatamente como hoje — sem mudança.
2. Um dispatcher checa `Capacitor.isNativePlatform()` no lugar da chamada direta a `agendarDescanso`:
   - **Nativo:** `notificacoes-nativas.ts` chama `LocalNotifications.schedule()` com `trigger: { at: new Date(fimEm) }`, título "Descanso acabou", corpo (próximo exercício, já calculado como hoje), som customizado — agendado no sistema, sem rede.
   - **Web:** continua chamando `agendarDescanso` (servidor), sem mudança.
3. `cancelarDescanso`/reagendamento por ±15s seguem o mesmo dispatcher.
4. `TimerDescanso` (componente visual) não muda — já é cosmético e some ao bloquear a tela, independente de quem dispara o aviso de fim.

Permissão: primeira abertura do app nativo pede `LocalNotifications.requestPermissions()` — gesto único, equivalente ao botão que já existe pra ativar push na versão web.

## Pipeline de build e instalação

`codemagic.yaml` na raiz do repo (tier grátis, repo privado): instala deps (pnpm), builda o web (`vite build`), roda `cap sync ios`, arquiva com Xcode **sem assinatura** (`CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO`), empacota um `.ipa` não assinado como artefato. Quem assina de fato é o AltServer no seu Windows, usando seu Apple ID grátis — o Codemagic não precisa de nenhum certificado Apple.

Esse é o ponto menos validado do plano: a combinação exata "Codemagic gera `.ipa` não assinado → AltServer resina e instala" não foi testada nessa versão específica das ferramentas. Ordem de validação, por isso:

1. **Spike isolado primeiro** — projeto Capacitor "hello world" sem nenhuma feature do Hércules, só pra provar a cadeia inteira: Codemagic builda → baixa `.ipa` → AltServer instala no iPhone. Só depois disso funcionar entra código de GPS/notificação.
2. Cadeia provada → adiciona background-geolocation, testa Corrida com tela bloqueada de verdade (caminhada real, não emulador).
3. Depois adiciona notificação local, testa descanso com tela bloqueada.

## Casos de borda / tratamento de erro

- Permissão de localização negada ou só "Ao Usar o App": GPS se comporta igual à versão web hoje (gaps por segmento) — sem crash, só sem o ganho.
- Permissão de notificação negada: mantém `TimerDescanso` visual como hoje; sem fallback automático pro push do servidor (app pessoal single-user, não vale a complexidade).
- Expiração de 7 dias da assinatura AltStore: não é bug de código, é rotina — abrir o AltServer perto do wifi de casa periodicamente pra renovar.

## Testes

- **Manual, GPS:** correr um trajeto real com o app nativo, tela bloqueada por trechos longos; conferir no mapa/estatísticas que não abriu segmento novo nesses trechos (hoje abriria, por causa do `GAP_MS`).
- **Manual, descanso:** iniciar descanso, bloquear a tela, conferir que a notificação chega no horário certo com som customizado, em pelo menos 5 repetições (pra cobrir a intermitência relatada no push atual).
- **Manual, pipeline:** spike "hello world" instala e abre no iPhone via AltStore antes de qualquer feature — critério de saída da Fase 0.
- Nenhum teste automatizado novo — mudança é native shell + plugins, sem lógica de negócio nova testável fora do dispositivo real.

## Riscos

- **Sideload via AltStore não confirmado nessa combinação de ferramentas** — mitigado pelo spike da Fase 0 antes de investir no resto.
- **Plugin comunitário de background geolocation pode não ser preciso/estável o suficiente** — se falhar em teste real, próxima opção é plugin nativo próprio em Swift (mais trabalho, zero dependência externa); Transistorsoft fica descartado por ser pago.
- **Renovação de 7 dias do AltStore é fricção recorrente**, não um risco técnico — aceito conscientemente pela ausência de custo.
