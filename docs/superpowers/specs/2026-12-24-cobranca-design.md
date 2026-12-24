# Cobrança (etapa 3 de 4 rumo à Play Store): Design

> Desenho aprovado pelo Angelo em 2026-12-24. Depende da etapa 2 (`2026-12-24-conta-publica-design.md`), já em produção com o cadastro fechado, e dos treinos (`2026-12-24-treinos-design.md`), que entram antes.

## Objetivo

Quem baixa o app treina de graça com limites e pode assinar pela Play para liberar tudo. O servidor decide o que cada conta acessa.

## Decisões do Angelo

| Tema | Decisão |
|---|---|
| Fichas prontas no grátis | 2 exercícios liberados em cada uma; sem edição |
| Fichas próprias no grátis | 1 no total, somando todos os treinos, sem limite de exercícios |
| Livre no grátis | Corrida e histórico |
| Só na assinatura | Gráficos de evolução; fichas prontas completas e editáveis; mais de 1 ficha própria |
| Preço | R$ 9,90 por mês ou R$ 99,00 por ano |
| Teste | 7 dias grátis no mensal e no anual, uma vez por pessoa |
| Fim da assinatura | Escolhe 1 ficha própria; as outras ficam visíveis com cadeado e voltam ao assinar. Nada é apagado |
| 8 contas atuais | Sem limite e sem pagar |

## Fora de escopo

- Envio à Play e compra real (etapa 4), iOS, pagamento pelo site, cupom, plano familiar, reembolso pelo app.
- Serviço de terceiros para cobrança (RevenueCat): mandaria dados das pessoas a mais uma empresa. O servidor fala direto com o Google.

## 1. Acesso

Uma função no servidor responde se a conta tem **acesso completo**. Todas as rotas usam essa mesma resposta. É completo quando:

1. a conta é cortesia; ou
2. existe assinatura válida (seção 4); ou
3. a cobrança está desligada (`COBRANCA_ATIVA` diferente de `true`), para ninguém ficar limitado sem ter como assinar.

`GET /api/v1/auth/check` passa a devolver o plano: `completo`, origem (`cortesia`, `assinatura`, `cobranca-desligada` ou `gratis`), validade, se vai renovar e se falta escolher a ficha.

## 2. Banco

- `usuarios.cortesia`: booleano. Verdadeiro nas contas existentes e nas criadas pelo admin; falso em quem se cadastra.
- `usuarios.play_conta_id`: UUID aleatório e único. É o identificador enviado ao Google na compra; não revela quem é a pessoa.
- `usuarios.ficha_livre_id`: ficha própria escolhida no fim da assinatura. Vazio quando não há escolha.
- `rotinas.pronta`: booleano. Verdadeiro só nas criadas pela primeira entrada; falso em todas as existentes.
- Tabela `assinaturas`: conta (apaga em cascata), token da compra (único), plano, estado informado pelo Google, validade, renovação automática, última consulta com sucesso, criação.

## 3. Limites no grátis

**Ficha pronta (`pronta = true`)**

- Liberados: os 2 primeiros exercícios pela ordem da ficha. Os outros vêm na resposta marcados como bloqueados.
- O treino começa só com os liberados, também ao registrar um treino passado.
- Permitido: carga, repetições e RPE no treino, dia da semana, apagar a ficha. A carga continua sendo lembrada na ficha.
- Recusado: nome, acrescentar, trocar, remover ou reordenar exercício, mudar a prescrição e mudar o número de séries, no editor e durante o treino.

**Ficha própria (`pronta = false`)**

- Criar é recusado quando já existe 1 ficha própria viva, em qualquer treino. Criar, renomear, ativar e apagar treinos é livre.
- Com 1 só, ela é a liberada. Com mais de 1, vale a `ficha_livre_id`; enquanto a pessoa não escolhe, todas ficam bloqueadas.
- Ficha bloqueada: pode ser vista e apagada; não pode ser treinada nem editada.
- A escolha é fixa. Só muda se a ficha escolhida for apagada, ou se a pessoa assinar de novo, o que limpa a escolha.

**Evolução:** a rota dos gráficos recusa. A "última vez" mostrada no treino continua livre.

**Assinante que edita uma ficha pronta** (qualquer item recusado acima) a transforma em própria, na mesma transação.

**Recusa:** resposta 403 com `motivo: "plano"`. O app abre a tela de assinatura. A fila offline descarta o item recusado por plano, para não travar os seguintes.

**Treino feito offline é sempre aceito,** mesmo que a assinatura tenha acabado no meio. Um treino em andamento na hora do vencimento pode ser concluído.

## 4. Assinatura

**Produto na Play:** `hercules_completo`, com os planos `mensal` e `anual`, cada um com oferta de 7 dias para quem nunca assinou. O app mostra preço e oferta que a Play informa, nunca valores fixos no código.

**Compra**

1. O app abre a compra da Play com o `play_conta_id`.
2. Envia o token a `POST /api/v1/assinatura`.
3. O servidor consulta o Google (`purchases.subscriptionsv2`), confere pacote, produto e dono, grava e confirma a compra ao Google. Sem essa confirmação em 3 dias, o Google devolve o dinheiro.
4. Se o app fechar no meio, ele reenvia as compras existentes na próxima abertura. "Restaurar compra" faz o mesmo.

**Uma assinatura, uma conta.** O token fica com a conta do `play_conta_id`. Se esse dono existir e for outro, o servidor recusa e explica. Se a conta dona foi excluída, a nova conta pode assumir a assinatura.

**Troca entre mensal e anual:** a compra nova aponta para a anterior, que o servidor encerra.

| Estado no Google | Acesso |
|---|---|
| Ativa, inclusive no teste | Sim |
| Cancelada, ainda no período pago | Sim, até a validade |
| Tolerância de pagamento | Sim |
| Pagamento pendente, suspensa, pausada, vencida ou revogada | Não |

**Consulta:** na compra, quando o app abre e a última consulta tem mais de 24 horas, e em uma rotina diária do servidor. Um cancelamento com devolução pode levar até 24 horas para aparecer. Os avisos automáticos do Google (Pub/Sub) ficam de fora: exigem mais um serviço e não mudam o resultado para a pessoa.

**Google fora do ar:** o último estado confirmado continua valendo até 3 dias depois da validade. Uma compra nunca confirmada não libera acesso.

## 5. App e site

- **Assinatura:** o que libera, mensal e anual, data e valor da primeira cobrança, "Restaurar compra", links para termos e privacidade. Abre por qualquer cadeado e em Mais.
- **Escolha da ficha:** aparece quando a assinatura acaba e há mais de 1 ficha própria. Avisa que a escolha é fixa.
- **Minha conta:** plano, validade, e link para gerenciar na Play.
- **Excluir conta:** quem tem assinatura ativa vê, antes de confirmar, que excluir não cancela a cobrança do Google, com o link para cancelar.
- **Site:** mostra os mesmos cadeados e diz que a assinatura é feita no app. Não vende.
- **Offline:** o app guarda o último plano junto da sessão local e aplica os mesmos limites ao montar o treino. Se a validade guardada passou há mais de 3 dias, trata como grátis até falar com o servidor.
- **Plugin:** `@capgo/native-purchases`, linha 8.x, compatível com o Capacitor 8 do projeto. A trava contra rastreadores no manifesto continua valendo.

## 6. Configuração e dados

- Variáveis: `COBRANCA_ATIVA`, `PLAY_PACOTE` e `PLAY_CREDENCIAL` (caminho do arquivo da conta de serviço, fora do Git, só leitura para o usuário `hercules`). Ligada sem credencial, a API não sobe.
- Token de compra e credencial nunca vão para o log.
- Privacidade: incluir que o Google processa o pagamento, que não vemos o cartão, e que guardamos o identificador da compra e o estado da assinatura.
- Termos: preço, renovação automática, teste, cancelamento e o que muda no grátis. A versão dos termos muda.

## 7. Testes

- **Unidade:** estados do Google e datas, exercícios liberados, escolha da ficha, plano offline.
- **API com Google simulado:** compra, reenvio repetido, token de outra conta, conta dona excluída, troca de plano, cancelamento, vencimento, Google fora do ar.
- **Limites:** cada rota recusada, por conta grátis, cortesia e assinante. Uma conta grátis não contorna o limite chamando a API direto.
- **Contas atuais:** as 8 seguem com acesso completo com a cobrança ligada.
- **Emulador:** cadeados, tela de assinatura com loja simulada, escolha da ficha e offline.
- **Compra real:** só na etapa 4, com testadores da Play. A etapa 3 não conta como provada até lá.

## Depende do Angelo

- Perfil de pagamentos da Play Console: dados bancários e fiscais. Confirmar com o contador se a receita entra no CPF ou no MEI.
- Criar o produto, os planos e as ofertas, e dar acesso à conta de serviço (faremos juntos na etapa 4).

## Ordem de entrada no ar

1. Código em produção com `COBRANCA_ATIVA=false`: nada muda para ninguém.
2. Etapa 4: app na Play em teste, produto criado, compra real provada.
3. `COBRANCA_ATIVA=true`, e só então o cadastro abre ao público.
