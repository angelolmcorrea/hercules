# Conta pública (etapa 2 de 4 rumo à Play Store): Design

> Desenho aprovado pelo Angelo em 2026-12-24. Depende da etapa 1 (`2026-12-24-app-android-capacitor-design.md`).

## Objetivo

Qualquer pessoa consegue baixar o app Android, criar a própria conta, começar a treinar com uma ficha sugerida, recuperar a senha e apagar a conta, sem o Angelo participar.

## Decisões do Angelo

| Tema | Decisão |
|---|---|
| Entrada | E-mail e senha, ou Google. Quem cadastrou por um entra só por ele |
| Onde cadastra | Só no app Android. Login no app e no site |
| Primeira entrada | Escolhe 2, 3 ou 4 dias e recebe fichas prontas; pode pular |
| Envio de e-mail | Pela caixa do `correainfo.com.br` na GoDaddy |
| Contato | `contato@correainfo.com.br` |
| Idade | Só maiores de 18 anos |
| Plataforma | Só Android por enquanto; iOS não é compilado nem testado |

## Fora de escopo

- Cobrança e limites do plano grátis (etapa 3), envio à Play (etapa 4), iOS.
- Trocar de e-mail, trocar de método, unir contas, dar e-mail às 8 contas atuais.
- Painel novo de administração.

## 1. Contas

Migration em `usuarios`:

- `metodo`: `usuario`, `email` ou `google`. As contas existentes e as criadas pelo admin ficam `usuario`.
- `nome`: texto, obrigatório nos métodos novos.
- `email`: gravado sem espaços e em minúsculas, único quando preenchido.
- `google_id`: identificador fixo que o Google dá à pessoa (`sub`), único quando preenchido. É por ele que a conta é achada, nunca pelo e-mail.
- `termos_versao` e `termos_aceitos_em`; `boas_vindas_em` (nulo enquanto a pessoa não passou pela primeira entrada).
- `usuario` e `senha_hash` passam a aceitar nulo.
- `CHECK` por método: `usuario` exige usuário e senha; `email` exige e-mail e senha; `google` exige e-mail e `google_id`, sem senha.

As contas existentes recebem `boas_vindas_em` preenchido, para não verem a tela de boas-vindas. O app passa a mostrar `nome`, e na falta dele o `usuario`. A lista do admin mostra nome, e-mail e método.

O acesso livre das 8 contas é assunto da etapa 3; `metodo = 'usuario'` já as distingue.

## 2. Códigos por e-mail

Tabela `codigos_email`: finalidade (`cadastro`, `senha` ou `exclusao`), e-mail, hash do código, tentativas, validade, dados do cadastro pendente (nome, hash da senha, versão dos termos).

- 6 dígitos de gerador criptográfico, guardados só como HMAC com segredo do servidor.
- Vale 15 minutos e aceita 5 tentativas. Reenvio após 60 segundos, que troca o código do mesmo pedido.
- **O código só vale junto do pedido que o gerou**, um identificador aleatório que fica no aparelho. Sem isso, um estranho poderia iniciar um cadastro com o e-mail de outra pessoa, e o código digitado por ela confirmaria a senha dele. Pedidos para contas que não existem recebem um identificador falso, igual aos outros.
- O nome digitado nunca vai no e-mail, para ninguém usar o Hércules como remetente de mensagens próprias.
- O uso é atômico: dois envios simultâneos do mesmo código não criam duas contas.
- Linhas vencidas são apagadas pelo servidor, o que inclui os cadastros não concluídos.

## 3. Rotas

| Rota | Faz |
|---|---|
| `POST /api/v1/cadastro` | Recebe nome, e-mail, senha, aceite e declaração de idade; envia o código |
| `POST /api/v1/cadastro/confirmar` | Pedido e código; cria a conta e já entra |
| `POST /api/v1/login` | Aceita usuário ou e-mail no mesmo campo |
| `POST /api/v1/login/google` | Confere o token do Google; entra, ou responde que falta o aceite dos termos |
| `POST /api/v1/senha/codigo` e `/senha/redefinir` | Recuperação; ao redefinir, derruba todos os acessos abertos |
| `POST /api/v1/codigo/reenviar` | Novo código para o mesmo pedido; responde sempre igual |
| `DELETE /api/v1/conta` | Exclui a própria conta, já logado |
| `POST /api/v1/conta/exclusao/codigo` e `/confirmar` | Exclusão pela página web, para quem esqueceu a senha |
| `POST /api/v1/conta/boas-vindas` | 2, 3, 4 ou pular |

- A senha nova tem de 8 a 128 caracteres, em todas as rotas que definem senha. As senhas atuais mais curtas continuam entrando.
- **Conta Google só nasce pelo app.** No site, um Google desconhecido recebe "Crie sua conta no app". O servidor distingue os dois pela origem do pedido. É regra de produto, não proteção: a API é pública.
- As rotas novas entram na lista de rotas abertas do `app.ts`, uma a uma.

### Não revelar quem tem conta

- No cadastro, a resposta é a mesma para e-mail novo e já usado. Se já existe, o e-mail enviado diz "você já tem conta" e por qual método entrar.
- Na recuperação, a resposta é sempre a mesma e sai antes do envio. Conta Google recebe um e-mail explicando que ela entra com o Google.
- Login errado diz "Usuário ou senha incorretos", como hoje, com o botão do Google sempre visível.
- Quem entra com o Google e já tem conta por e-mail pode ver o aviso na tela, pois o Google provou que o endereço é dele.

## 4. Google

- **App:** `@capgo/capacitor-social-login` na versão 8 (`8.7.13`; a 9 exige Capacitor 9), com a tela nativa do Android.
- **Site:** botão oficial do Google Identity Services.
- **Servidor:** `google-auth-library` confere assinatura, validade, destinatário (`aud`), e-mail verificado e o `nonce` assinado pelo servidor, que só pode ser usado uma vez.
- Se o script do Google não carregar, o login por e-mail continua funcionando.
- **Chaves cadastradas no Google Cloud:** a de debug, a nossa (`hercules-android.keystore`) e a de assinatura da Play, que só existe após o primeiro envio. Sem a última, o login funciona no teste e falha no app baixado da loja. Vira item obrigatório da etapa 4.

## 5. E-mail

- `nodemailer`, com `SMTP_*` no `.env`, como no BerinFit. Remetente: `Hércules <contato@correainfo.com.br>`. Sem configuração, em desenvolvimento, o conteúdo vai para o log; em produção a API recusa o pedido com erro claro.
- Se o envio do cadastro falhar, a pessoa vê "Não conseguimos enviar o e-mail. Tente de novo." O código nunca vai para o log em produção.
- **Teto:** a GoDaddy informa 500 envios por SMTP por dia por caixa, e outras fontes citam 250. A trava do app começa em 200 por dia, configurável. Ao atingi-la, o cadastro por e-mail pausa com mensagem, a recuperação de senha tem 50 envios reservados e o login com Google continua.
- **Risco aceito:** o app divide a caixa com os e-mails da Corrêa Info. Reclamações de spam ou senha vazada afetam os dois. Trocar de provedor é só mudar `SMTP_*`.
- **A conferir antes de programar o envio:** se a caixa `contato@correainfo.com.br` existe, qual produto da GoDaddy é (Workspace ou Microsoft 365, que usam servidores diferentes) e se a VPS consegue conectar. Se for Microsoft 365, o envio por usuário e senha pode estar bloqueado, e a escolha volta ao Angelo.

## 6. Limites contra abuso

Hoje o login bloqueia o IP por 15 minutos após 5 erros. No celular, muita gente divide o mesmo IP da operadora, e um desconhecido bloquearia os outros.

| O quê | Limite |
|---|---|
| Login errado | 5 por conta e IP; 50 por IP, a cada 15 minutos |
| Envio de código | 5 por e-mail e 20 por IP, por dia |
| Tentativa de código | 5 por código; 30 por IP, a cada 15 minutos |
| Total de e-mails | trava da seção 5 |

Os limites de envio ficam no banco, para resistir a reinício; os de login seguem em memória. O cálculo da senha passa a ser assíncrono, para um pico de cadastros não travar a API.

## 7. Telas

- **Entrada (app):** "Entrar com Google", campos de e-mail ou usuário e senha, "Criar conta", "Esqueci a senha".
- **Entrada (site):** igual, sem "Criar conta"; no lugar, "Crie sua conta no app Android". O link da loja entra na etapa 4.
- **Criar conta:** nome, e-mail, senha, uma caixa para "Tenho 18 anos ou mais e aceito os Termos" e outra, separada, para o uso dos dados de saúde e localização. Nenhuma vem marcada. No Google, as duas aparecem na primeira entrada, antes de a conta ser criada.
- **Código:** campo numérico que aceita colar, reenvio com contagem, voltar para corrigir o e-mail. Fechar e abrir o app mantém a etapa.
- **Conta:** nome, e-mail, método; trocar senha só para quem tem senha; excluir conta.
- **Páginas públicas do site**, abertas sem login: `/privacidade`, `/termos`, `/excluir-conta`. Hoje o `AuthGate` envolve todas as rotas, então elas ficam fora dele.

## 8. Fichas iniciais

As fichas são copiadas para a conta com os dias marcados e viram dela. Repetir o pedido não duplica. Sem peso sugerido. São 3 séries de 12 repetições, com 90 segundos de descanso; em panturrilha e abdômen, 15 repetições e 60 segundos. O banco só aceita um número de repetições, sem faixa e sem tempo, por isso não há "10 a 12" nem prancha.

**2 dias (segunda e quinta), corpo inteiro**

- **A:** `machine-leg-press`, `machine-chest-press`, `machine-pulldown`, `seated-leg-curl`, `machine-lateral-raise`, `crunches`
- **B:** `dumbbell-goblet-squat`, `chest-supported-dumbbell-row`, `selectorized-overhead-press-machine`, `machine-hip-thrust`, `dumbbell-curl`, `cable-rope-pushdown`

**3 dias (segunda, quarta e sexta), A/B/C**

- **A, peito, ombro e tríceps:** `machine-chest-press`, `dumbbell-incline-bench-press`, `selectorized-overhead-press-machine`, `machine-lateral-raise`, `cable-rope-pushdown`
- **B, costas e bíceps:** `machine-pulldown`, `chest-supported-dumbbell-row`, `reverse-pec-deck`, `dumbbell-curl`, `dumbbell-hammer-curl`
- **C, pernas e abdômen:** `machine-leg-press`, `machine-leg-extension`, `seated-leg-curl`, `machine-hip-thrust`, `standing-calf-raise-machine`, `crunches`

**4 dias (segunda, terça, quinta e sexta), superior e inferior**

- **Superior A:** `machine-chest-press`, `machine-pulldown`, `selectorized-overhead-press-machine`, `dumbbell-curl`, `cable-rope-pushdown`
- **Inferior A:** `machine-leg-press`, `seated-leg-curl`, `machine-leg-extension`, `standing-calf-raise-machine`, `crunches`
- **Superior B:** `dumbbell-incline-bench-press`, `chest-supported-dumbbell-row`, `machine-lateral-raise`, `reverse-pec-deck`, `dumbbell-hammer-curl`
- **Inferior B:** `dumbbell-goblet-squat`, `machine-hip-thrust`, `machine-hip-abduction`, `machine-seated-calf-raise`, `crunches`

Aviso na tela: "Sugestão geral para quem está começando. Não substitui a orientação de um profissional de educação física. Se você tem dor, lesão ou problema de saúde, consulte um médico antes."

É uma proposta sem validação técnica. **As fichas não vão ao ar sem a revisão do Angelo**, de preferência com um profissional de educação física.

## 9. Exclusão de conta

- **No app:** Conta, "Excluir minha conta", o que será apagado, e confirmação com a senha ou com uma nova entrada no Google. É imediata, sem prazo de arrependimento.
- **No site:** `/excluir-conta` cita o Hércules e explica o que é apagado. Confirma com código por e-mail, o que serve às contas de e-mail e às do Google, ou com usuário e senha, para as contas antigas. Não exige instalar o app. Serve de link web exigido pela Play. Para quem não conseguir por nenhum caminho, o contato por e-mail.
- Apaga perfil, fichas, treinos, corridas, exercícios próprios, notificações e acessos. O último admin não pode se excluir.
- Testado no banco local, com transação desfeita: a exclusão funciona com exercício próprio usado em ficha e em treino registrado. Falta cobrir corridas e perfil; tudo vira teste automático.
- **Limpeza do aparelho ao sair, excluir ou trocar de conta:** hoje sair não apaga `hercules.fila`, `hercules.sessao-local`, `hercules.descanso` nem `hercules.corrida.*`. Um treino pendente de uma pessoa poderia ir para a conta da próxima. Todos passam a ser limpos. O aparelho também guarda de quem são os dados: se a sessão vencer e outra pessoa entrar, a limpeza acontece mesmo sem o "Sair". Se houver treino não sincronizado ao sair, o app avisa antes.

## 10. Privacidade e backup

- Responsável: Corrêa Info, `contato@correainfo.com.br`. Razão social e CNPJ que aparecem no texto são confirmados com o Angelo.
- A política descreve o que o app realmente guarda: nome, e-mail, peso, altura, objetivo, treinos e trajetos de corrida com GPS, inclusive com a tela apagada; que o servidor fica na VPS e em que país; que Google, GoDaddy e OpenStreetMap participam; e como apagar tudo.
- Eu escrevo os textos; eles não passaram por advogado. O Angelo revisa antes de publicar.
- **O Hércules não tem backup automático registrado no runbook, só cópias manuais.** Com clientes de fora, isso precisa existir antes de abrir o cadastro: cópia diária, 14 dias de retenção, com teste de restauração. A cópia fica também fora da VPS, em destino a escolher com o Angelo.
- A política informa que dados excluídos somem dos backups em até 14 dias. As cópias manuais antigas em `/var/backups` e `/root/backups` contrariam isso; apagá-las depende do "sim" do Angelo.

## 11. Entrada no ar

- O cadastro nasce desligado por `CADASTRO_ABERTO=false`. O código pode ir à produção sem abrir nada; login, recuperação e exclusão funcionam.
- Liga só com: backup testado, textos e fichas revisados e entrega de e-mail conferida.
- A migration roda com dump antes. A volta (`down`) falha se já houver contas novas, em vez de perder dados.

## Critérios de aceite

1. As 8 contas entram como hoje, com os mesmos dados.
2. Cadastro por e-mail e por Google, do zero até o primeiro treino, no emulador.
3. O e-mail chega na caixa de entrada do Gmail e do Outlook, não no spam, em até 1 minuto.
4. Cada método recusa o outro com a mensagem certa, sem revelar contas a terceiros.
5. Código errado, vencido, reutilizado e enviado duas vezes ao mesmo tempo são recusados.
6. Redefinir a senha derruba os outros aparelhos.
7. Excluir a conta com ficha, treino, corrida e exercício próprio não deixa nenhuma linha, no app e na página web.
8. Trocar de conta no mesmo aparelho não leva nada da anterior.
9. Com `CADASTRO_ABERTO=false`, nenhuma rota cria conta, nem pelo Google.
10. Todos os exercícios das fichas iniciais existem no catálogo.
11. Uma cópia de backup é restaurada em banco separado e confere.

## Depende do Angelo

1. Caixa `contato@correainfo.com.br` e a senha dela no `.env`, sem passar pelo chat.
2. Projeto no Google Cloud, com guia passo a passo.
3. Revisão das fichas, da política e dos termos; razão social e CNPJ.
4. Destino do backup fora da VPS.
5. "Sim" para cada mudança em produção.
