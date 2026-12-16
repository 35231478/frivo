# Fluxo de caixa, extrato, competência e contas financeiras: perguntas para o Edione

Cada pergunta vem com a sugestão. A proposta (`proposta.md`) já está escrita com a sugestão; se a resposta for
outra, muda só o item indicado.

**Respondidas (Edione, 09/12, 23:23): "pode fazer tudo com sugestão".** As 8 ficam como a sugestão, e a coluna
"Resposta" abaixo é a que vale. Nada muda na proposta.

**Regra desta fase (09/12):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho, mesmas
opções), com componentes, cores e identidade do Frivo, sem marca nem textos de ajuda deles. Melhorias próprias
do Frivo só depois que o financeiro estiver 100% concluído.

**Perguntas novas (Edione, 10/12):** "Posta todas as NOVAS perguntas sempre igual CÁ". Daqui em diante, toda
pergunta nova se resolve igual ao Conta Azul, sem esperar resposta. Onde falta print, a parte sai pelo rascunho no
padrão do Conta Azul, e o PR diz o que conferir; quando o print chegar, o ajuste vem num PR pequeno.

| # | Pergunta | Resposta (a sugestão) | Onde entra |
|---|---|---|---|
| 1 | **Conta vencida e não paga no fluxo diário.** Pelo print não dá para ver onde o Conta Azul põe uma receita ou despesa que já venceu e continua em aberto. Ela entra no saldo projetado dos próximos dias? | **Entra no dia de hoje, em cinza, e soma no saldo projetado.** O saldo do fim do mês já conta com o que está atrasado. Se a equipe vê de outro jeito no Conta Azul, seguimos o de lá. **Conferido no print de 10/12: o Conta Azul deixa a vencida fora do saldo, e o Frivo também (abaixo)** | Proposta, Partes 1, 2 e 4 |
| 2 | **Movimentos sem conta.** Todo pagamento de hoje e os recebimentos antigos não dizem de que conta saiu ou entrou o dinheiro. O Conta Azul mostra esses como "(Em branco)" no filtro de conta. Fazemos igual? | **Igual ao Conta Azul.** Aparecem como "(Em branco)" no extrato e no fluxo, e numa linha "(Em branco)" em Contas financeiras, para os totais baterem. A equipe aponta a conta quando quiser, pelo "Alterar conta" em lote. Nada muda sozinho. Antes, um script só de leitura mostra quantos são em cada empresa | Proposta, Partes 1 e 6 |
| 3 | **O que o fluxo do Frivo tem e o do Conta Azul não.** Os cards "A faturar (orçamentos aprovados)", "Perdas do mês" e "Saldo previsto" saem do Fluxo de caixa quando ele virar o diário do Conta Azul. Ficam onde? | **No Painel financeiro**, onde "A faturar" e "Saldo previsto" já estão. "Perdas" segue como filtro em Contas a receber. O fluxo fica só com o que é conta ou dinheiro, como no Conta Azul | Proposta, 4.4 |
| 4 | **Conciliação: de onde vem o extrato do banco.** O Conta Azul busca sozinho em alguns bancos e aceita arquivo nos outros. Quais bancos a equipe concilia hoje, e de que jeito? | **Arquivo OFX primeiro**, que todo banco exporta. O Inter pela API, sem arquivo, depois (precisa ligar a permissão de extrato no aplicativo do Inter de cada empresa). A busca automática em vários bancos fica fora: exige contrato com um provedor autorizado pelo Banco Central | Proposta, Parte 7 |
| 5 | **Menu e nome.** O Conta Azul usa uma lista só, na ordem: Outras contas, Visão de competência, Contas a pagar, Contas a receber, Extrato de movimentações, Fluxo de caixa. O Frivo usa grupos (Recebimentos, Pagamentos, Tesouraria). Seguimos a lista do Conta Azul? E a tela "Contas bancárias" passa a se chamar "Contas financeiras"? | **Sim nos dois.** A lista na ordem do Conta Azul, com o Painel financeiro em cima. O que só o Frivo tem fica logo depois, no mesmo lugar de hoje: Medições e Faturamento de contratos junto de Contas a receber; Despesas de campo e Pedidos de compra junto de Contas a pagar; Notas fiscais, Dados fiscais e Custo de pessoal no fim. Fornecedores vai para Cadastros. Entra por último, num PR só de menu | Proposta, Parte 8 e PR F12 |
| 6 | **Quem vê.** Extrato, transferência, conciliação e Visão de competência mostram receitas e despesas juntas, com saldo. Quem pode ver e mexer? | **A permissão "Fluxo de caixa" de hoje**, que já é a de quem cadastra contas bancárias. Quem só tem Contas a receber continua vendo só a lista dele | Proposta, Partes 2, 3, 5 e 7 |
| 7 | **Saldo na lista de contas.** A lista do Conta Azul não mostra saldo: ele aparece só dentro de cada conta ("Saldo atual"). A lista do Frivo mostra hoje o saldo de cada conta e o total. Tiramos? | **Fica a coluna "Saldo atual"** no fim da lista, com "(Em branco)" e "Saldo de todas as contas" embaixo. É o que o Frivo já tem, e o total bate com o fluxo e o extrato | Proposta, Parte 6 |
| 8 | **Cartão de crédito.** No Conta Azul, o cartão tem uma tela só para faturas. A equipe usa? | **Agora o cartão entra só como tipo de conta**: a despesa paga no cartão sai dele, e a fatura paga vira transferência da conta corrente para o cartão. A tela de faturas vem depois, com os prints dela | Proposta, Parte 6 |

**Pergunta 1, conferida no print de 10/12.** A sugestão dizia "se o Conta Azul faz de outro jeito, seguimos o
de lá". O ⓘ do Saldo no extrato do Conta Azul diz que o que está em aberto de parcela vencida não entra no saldo.
Então, no Frivo, a vencida em aberto aparece na data dela, com o selo Vencido, e fica fora do saldo projetado; o que
está em aberto e não venceu soma no saldo, em cinza. O F2 já sai assim.

## Prints do Conta Azul

Só para consulta, como os outros: não entram no repositório.

**Recebidos em 10/12:** Personalizar colunas (as 14), Mais filtros inteiro, extrato com transferência e conta em
aberto e os ⓘ, Nova transferência até o fim, Importar ▾, fluxo diário (Exportar ▾ e uma conta no filtro), fluxo
mensal (grupo aberto e as últimas linhas), Visão de competência (Mais filtros, Ações ▾ e Editar em lote), Ações da
conta ▾, Configurar conciliação e a aba Movimentações. Depois, o cadastro de conta: o passo 2 de Conta Caixinha
e de Cartão de crédito e o passo 3, "Informe o saldo" (a conta "Dinheiro Espécie" da lista,
com o tipo "Dinheiro", provavelmente é uma Caixinha: o cadastro dela não foi aberto).

Da conciliação, também em 10/12: a tela de pendências com a barra de lote e os cartões, "Buscar lançamento" e
"Lançamentos arquivados".

**Não vieram, e o que fica no lugar:**

1. **Análise por categorias** (abre em outra janela): é a Parte 4.3, a última do fluxo. O F7 sai pelo rascunho e
   o PR diz o que conferir.
2. **Um par já achado pelo Conta Azul** na conciliação: o cartão segue o rascunho.
3. **"Editar" de uma linha do banco**: sai pelo rascunho no F10, marcado para conferir.
4. **Nova transferência com data futura**: o F3 aceita só até hoje. Segue o Conta Azul (data futura entra como
   em aberto) num PR pequeno, pelo rascunho, marcado para conferir.
