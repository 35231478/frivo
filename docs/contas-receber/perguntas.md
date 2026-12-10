# Contas a receber: perguntas e respostas do Edione

Respondidas em 09/12/2026. A proposta já está ajustada a elas.

**Regra desta fase (09/12, 19:17):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho,
mesmas opções), com componentes, cores e identidade do Frivo, sem marca nem textos de ajuda deles. Melhorias
próprias do Frivo só depois que o financeiro estiver 100% concluído.

**Perguntas novas (10/12, 06:33):** "Posta todas as NOVAS perguntas sempre igual CÁ". Daqui em diante, cada
pergunta nova se resolve como o Conta Azul faz, sem esperar resposta. O que o Conta Azul não mostra continua
vindo para o Edione.

| # | Pergunta | Resposta | Onde entra |
|---|---|---|---|
| 1 | Repetição sem data para terminar | **Não existe na receita.** A repetição tem sempre fim e sempre mostra "N/M" | Proposta 1.2 e 1.4. Limite de 120 ocorrências |
| 2 | Previsão de recebimento | **Entra**: lista, Editar e lote | Parte 2 e Parte 3 (PR 6) |
| 3 | Intervalo entre parcelas | **"Mensal, mesmo dia" como padrão, "A cada N dias" como opção** | Proposta 1.2 (PR 1) |
| 4 | Repetir × contrato | **Como sugerido**: o que tem OS, PMOC, medição ou nota é contrato; a repetição é para a cobrança simples | Dica da chave Repetir (PR 4) |
| 5 | Categoria de receita | **Plano separado** em categorias de receita e de despesa (abas), com grupos numerados e categorias dentro; Cadastrar escolhe o tipo; a receita só oferece as de receita; categorias padrão | Proposta 1.5, com a migração sem UPDATE sem OK (PR 2) |
| 6 | Rateio | **Entra**: chave "Habilitar rateio" abre as linhas de categoria, valor, %, centro de custo e rateio de centro, com "+ Adicionar categoria"; a lista mostra "2 categorias" | Proposta 1.6 (PR 3) |
| 7 | "1 de 12" no e-mail de cobrança e no boleto | **Sim.** No formato do Conta Azul, "2/3", e na lista no começo do resumo ("2/3 - …") | Proposta 1.3 (PR 1) |
| 8 | Inadimplentes | **Fica para depois**: o Edione vai pensar se é útil | Saiu desta rodada |

## Pergunta 9 e as respostas do pagar que mexem no comum

O Edione (09/12, 23:23): "pode fazer tudo com sugestão". Na pergunta 9 ele corrigiu às 23:25: "igual ao do Conta
Azul".

| # | Pergunta | Resposta | Como fica |
|---|---|---|---|
| 9 | **Nova receita ▾.** O botão oferece receita de serviço, de produto e diversa, como no Conta Azul? | **Igual ao do Conta Azul**: Receita de serviço, Receita de produto e Receita diversa, sem o "Preencher com a ajuda da IA" por enquanto. Nada de opção que não leva a lugar nenhum | Receita diversa abre o formulário. Receita de serviço abre a fila OS a faturar, de onde sai o Faturar da OS. Receita de produto não tem destino próprio no Frivo (não há nota de produto): abre o formulário já com a categoria de venda de produtos. **OK do Edione (10/12)** para as duas: serviço na fila OS a faturar e produto no formulário com a categoria |
| Pagar 1 | Repetição sem fim | Sempre com fim, nos dois lados, até 120 vezes | O módulo comum de repetição (PR 4) só tem a forma com fim. O "N/M" aceita total vazio para as regras sem fim que o pagar já tem, até acabarem |
| Pagar 4 | Fornecedor obrigatório | Opcional na despesa | O formulário comum: Cliente obrigatório na receita, Fornecedor opcional na despesa (`proposta.md`, 1.8) |
| Pagar 3 | Linha vencida | Barra vermelha fina à esquerda, nos dois lados | Exceção registrada no padrão visual. Entra na lista comum (PR 6) |
| Pagar 5 | Agendado | Só no pagar | O lote comum (PR 7) tem o encaixe; a receita não mostra |
| Pagar 6 | Conta padrão | Uma só | A mesma conta padrão vem como conta de recebimento e de pagamento |
| Pagar 7 | Conta obrigatória ao informar recebimento e pagamento | **Sim, igual à sugestão** (10/12, 06:32): obrigatória nos dois lados, na linha e no lote | O pagar ligou primeiro, com as peças comuns (`lib/financeiro/conta-obrigatoria.ts` e o campo `CampoContaBancaria`). No receber: Informar recebimento e "O cliente pagou" (recuperar a perda) pedem a "Conta de recebimento", que já vem com a da conta, senão a padrão da empresa. No lote, "A de cada conta" deixa de fora a conta sem conta bancária, com o motivo. Os recebimentos antigos sem conta ficam como estão; a baixa automática do boleto continua com a conta que o banco informa |

## Prints do Conta Azul

Recebidos em 10/12, todos os da lista. São só para consulta, como os outros: não entram no repositório. Cada
um é usado no PR da sua parte.

| Tela | Usado no |
|---|---|
| Categorias financeiras, as duas abas (e o plano em texto), e Configurar categorias padrão | PR 2 |
| Rateio e rateio de centro de custo | PR 3 |
| Configurações de repetição e Personalizar | PR 4 |
| Menu da Nova receita, menu da linha, detalhes da receita, Informar recebimento | PR 6 e seguintes |
| Ações em lote (Alterar valor, Alterar conta, Alterar vencimento ou previsão) | PR 7 |
| Relatórios ▾ e Importar ▾ | Parte 4 |

## Para o Edione decidir no caminho

- **Plano padrão de categorias** (1.5): a estrutura de grupos e a numeração de lá (17 grupos), sem o que era
  próprio de uma empresa. Está no PR 2 (`PLANO_PADRAO` em `lib/financeiro/plano-categorias.ts`) para ele
  conferir antes de valer para as empresas.
- **Categorias usadas nos dois lados** (1.5, passo 4): o script de uso mostra quais são. Para cada uma, ficar
  de um lado ou dividir. Dividir reescreve contas e só roda com o OK dele; por isso não entrou no PR 2.

A pendência do número da parcela e da venda recorrente não estava escrita no repositório. A proposta parte do
que o pedido diz e das respostas 1 e 7: cada conta gerada, parcela ou repetição, mostra o número dela no
conjunto ("1/12").
