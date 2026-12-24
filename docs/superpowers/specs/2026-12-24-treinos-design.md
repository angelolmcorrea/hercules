# Treinos agrupando fichas: Design

> Desenho aprovado pelo Angelo em 2026-12-24. Entra antes da cobrança (`2026-12-24-cobranca-design.md`), porque muda onde as fichas ficam.

## Objetivo

Um **Treino** reúne as fichas de uma semana. A pessoa pode ter vários e escolhe qual está ativo. A aba principal mostra só o ativo.

## Decisões do Angelo

| Tema | Decisão |
|---|---|
| Menu inferior | Treino, Fichas, Histórico, Corrida, Mais |
| Explorar | Sai do menu e vira item dentro de Mais |
| Aba Treino | A atual "Fichas", só com as fichas do treino ativo |
| Aba Fichas | Lista os treinos; ali se escolhe o ativo |
| Conta nova | Recebe três treinos prontos: 2, 3 e 4 dias |
| Contas atuais | As fichas vão para um "Treino 01" ativo; não recebem os prontos |
| Plano grátis | 1 ficha própria no total, somando todos os treinos |

## Fora de escopo

- Mover ficha entre treinos, duplicar ou reordenar treinos.
- Os limites do plano grátis em si, que são da etapa 3.
- Mudar o Histórico, que continua mostrando o nome da ficha.

## 1. Banco

- Tabela `treinos`: conta (apaga em cascata), nome, posição, ativo, datas e `deleted_at`.
- Um índice único parcial garante no máximo 1 treino ativo por conta.
- `rotinas.treino_id`: obrigatório. A posição da ficha passa a valer dentro do treino.
- **Migration:** toda conta que tem alguma ficha, mesmo apagada, ganha "Treino 01" ativo com todas elas, na ordem atual. Conta sem ficha não ganha nada. A volta da migration remove só o agrupamento e mantém as fichas.

## 2. Conta nova

- A primeira entrada cria três treinos: "Treino 2 dias", "Treino 3 dias" e "Treino 4 dias", com as fichas de `fichas-iniciais.ts` (9 ao todo).
- A pergunta "Quantos dias por semana você treina?" define qual fica ativo.
- Quem pula recebe os três, com nenhum ativo.
- Tudo na mesma transação; repetir a chamada não duplica.
- O texto da tela passa a dizer que dá para trocar depois na aba Fichas. "Pular e começar do zero" vira "Escolher depois".
- Conta criada pelo admin começa sem treinos, como hoje começa sem fichas.

## 3. Rotas

| Rota | Faz |
|---|---|
| `GET /api/v1/treinos` | Treinos da conta, com as fichas de cada um |
| `POST /api/v1/treinos` | Cria um treino vazio |
| `PATCH /api/v1/treinos/:id` | Renomeia |
| `POST /api/v1/treinos/:id/ativar` | Ativa e desativa o anterior, na mesma transação |
| `DELETE /api/v1/treinos/:id` | Apaga o treino e as fichas dele; recusa o ativo |

- `GET /api/v1/rotinas` devolve só as fichas do treino ativo. `POST /api/v1/rotinas` aceita `treinoId` e, sem ele, usa o ativo.
- **Versão antiga guardada no aparelho continua funcionando:** ela vê e cria fichas no treino ativo. Se a conta não tem treino ativo, criar uma ficha sem `treinoId` cria um treino novo já ativo.
- O nome automático é "Treino 01", "Treino 02" e assim por diante: o maior número já usado nesse formato, mais um.
- O primeiro treino de uma conta nasce ativo. Os seguintes nascem inativos.
- Toda rota confere o dono. Treino de outra conta responde 404.

## 4. Telas

**Treino (`/`)**

- Nome do treino ativo no topo, "Iniciar Treino" ou "Continuar treino", próximas fichas e a lista de fichas dele.
- "Próximas fichas" considera só as do treino ativo.
- O botão "+" cria ficha no treino ativo.
- Sem treino ativo: aviso com botão para a aba Fichas.

**Fichas (`/treinos`)**

- Um cartão por treino: nome, quantidade de fichas, dias da semana e a marca "Ativo".
- Botão "+" cria treino e o abre.

**Um treino (`/treinos/:id`)**

- Lista de fichas, "+" para criar ficha, "Ativar este treino", renomear e apagar.
- Apagar pede confirmação e diz quantas fichas vão junto. No ativo, a opção explica que é preciso ativar outro antes.

**Outras**

- **Mais:** item "Explorar exercícios", que abre a tela atual.
- **Editor da ficha:** "Voltar" leva ao treino da ficha.
- **Adicionar ao Histórico:** a escolha de ficha mostra todas, agrupadas por treino, com o ativo primeiro.

## 5. Regras e casos

- Trocar o ativo não mexe em treino em andamento, no histórico nem nas cargas.
- Apagar um treino mantém os treinos já feitos no histórico. Uma sessão em andamento de uma ficha apagada segue como hoje ao apagar ficha.
- Quem tem um único treino não consegue apagá-lo, mas pode apagar as fichas.
- **Offline (Android):** a lista de treinos entra no mesmo cache das outras leituras. Criar, ativar, renomear e apagar exigem internet, com aviso claro.

## 6. Testes

- **Migration:** ida e volta com cópia das contas locais; contagem de fichas igual e nenhuma sem treino.
- **API:** um só ativo, inclusive com duas ativações ao mesmo tempo; dono; apagar; conta nova com e sem escolha; chamada sem `treinoId`.
- **Isolamento:** o `smoke-isolamento` passa a cobrir treinos.
- **App:** próximas fichas só do ativo; nome automático; navegação pelas 5 abas no navegador e no emulador.
- **Produção, depois do deploy:** as 8 contas com as mesmas fichas, na mesma ordem.
