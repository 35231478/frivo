# Fluxo de caixa, extrato, competência e contas financeiras: perguntas para o Edione

Cada pergunta vem com a sugestão. A proposta (`proposta.md`) já está escrita com a sugestão; se a resposta for
outra, muda só o item indicado.

**Respondidas (Edione, 09/12, 23:23): "pode fazer tudo com sugestão".** As 8 ficam como a sugestão, e a coluna
"Resposta" abaixo é a que vale. Nada muda na proposta.

**Regra desta fase (09/12):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho, mesmas
opções), com componentes, cores e identidade do Frivo, sem marca nem textos de ajuda deles. Melhorias próprias
do Frivo só depois que o financeiro estiver 100% concluído.

| # | Pergunta | Resposta (a sugestão) | Onde entra |
|---|---|---|---|
| 1 | **Conta vencida e não paga no fluxo diário.** Pelo print não dá para ver onde o Conta Azul põe uma receita ou despesa que já venceu e continua em aberto. Ela entra no saldo projetado dos próximos dias? | **Entra no dia de hoje, em cinza, e soma no saldo projetado.** O saldo do fim do mês já conta com o que está atrasado. Se a equipe vê de outro jeito no Conta Azul, seguimos o de lá | Proposta, Partes 1, 2 e 4 |
| 2 | **Movimentos sem conta.** Todo pagamento de hoje e os recebimentos antigos não dizem de que conta saiu ou entrou o dinheiro. O Conta Azul mostra esses como "(Em branco)" no filtro de conta. Fazemos igual? | **Igual ao Conta Azul.** Aparecem como "(Em branco)" no extrato e no fluxo, e numa linha "(Em branco)" em Contas financeiras, para os totais baterem. A equipe aponta a conta quando quiser, pelo "Alterar conta" em lote. Nada muda sozinho. Antes, um script só de leitura mostra quantos são em cada empresa | Proposta, Partes 1 e 6 |
| 3 | **O que o fluxo do Frivo tem e o do Conta Azul não.** Os cards "A faturar (orçamentos aprovados)", "Perdas do mês" e "Saldo previsto" saem do Fluxo de caixa quando ele virar o diário do Conta Azul. Ficam onde? | **No Painel financeiro**, onde "A faturar" e "Saldo previsto" já estão. "Perdas" segue como filtro em Contas a receber. O fluxo fica só com o que é conta ou dinheiro, como no Conta Azul | Proposta, 4.4 |
| 4 | **Conciliação: de onde vem o extrato do banco.** O Conta Azul busca sozinho em alguns bancos e aceita arquivo nos outros. Quais bancos a equipe concilia hoje, e de que jeito? | **Arquivo OFX primeiro**, que todo banco exporta. O Inter pela API, sem arquivo, depois (precisa ligar a permissão de extrato no aplicativo do Inter de cada empresa). A busca automática em vários bancos fica fora: exige contrato com um provedor autorizado pelo Banco Central | Proposta, Parte 7 |
| 5 | **Menu e nome.** O Conta Azul usa uma lista só, na ordem: Outras contas, Visão de competência, Contas a pagar, Contas a receber, Extrato de movimentações, Fluxo de caixa. O Frivo usa grupos (Recebimentos, Pagamentos, Tesouraria). Seguimos a lista do Conta Azul? E a tela "Contas bancárias" passa a se chamar "Contas financeiras"? | **Sim nos dois.** A lista na ordem do Conta Azul, com o Painel financeiro em cima. O que só o Frivo tem fica logo depois, no mesmo lugar de hoje: Medições e Faturamento de contratos junto de Contas a receber; Despesas de campo e Pedidos de compra junto de Contas a pagar; Notas fiscais, Dados fiscais e Custo de pessoal no fim. Fornecedores vai para Cadastros. Entra por último, num PR só de menu | Proposta, Parte 8 e PR F12 |
| 6 | **Quem vê.** Extrato, transferência, conciliação e Visão de competência mostram receitas e despesas juntas, com saldo. Quem pode ver e mexer? | **A permissão "Fluxo de caixa" de hoje**, que já é a de quem cadastra contas bancárias. Quem só tem Contas a receber continua vendo só a lista dele | Proposta, Partes 2, 3, 5 e 7 |
| 7 | **Saldo na lista de contas.** A lista do Conta Azul não mostra saldo: ele aparece só dentro de cada conta ("Saldo atual"). A lista do Frivo mostra hoje o saldo de cada conta e o total. Tiramos? | **Fica a coluna "Saldo atual"** no fim da lista, com "(Em branco)" e "Saldo de todas as contas" embaixo. É o que o Frivo já tem, e o total bate com o fluxo e o extrato | Proposta, Parte 6 |
| 8 | **Cartão de crédito.** No Conta Azul, o cartão tem uma tela só para faturas. A equipe usa? | **Agora o cartão entra só como tipo de conta**: a despesa paga no cartão sai dele, e a fatura paga vira transferência da conta corrente para o cartão. A tela de faturas vem depois, com os prints dela | Proposta, Parte 6 |

## Prints do Conta Azul que faltam

Só para consulta, como os outros: não entram no repositório.

1. **Contas financeiras**: o passo 3 do cadastro ("Defina a forma de cadastro") aberto; o passo 2 de Conta
   Caixinha e de Cartão de crédito; "Ações da conta ▾" aberto; a aba Movimentações; "Configurar conciliação".
   Na lista, uma conta aparece com o tipo "Dinheiro", que não está entre os oito do cadastro: um print do
   cadastro dela diz se é a Conta Caixinha.
2. **Extrato, Personalizar colunas**: a lista inteira das 14 colunas (ela rola).
3. **Extrato, Mais filtros**: o meio da lista, entre "Previsão de pagamento/recebimento" e "Recorrência".
4. **Extrato com uma transferência e uma conta em aberto** na lista: como aparecem, a situação e o saldo. E o ⓘ
   das colunas Resumo e Saldo e do Total do período, abertos.
5. **Nova transferência** rolada até o fim (o que vem depois de Anexar arquivos).
6. **Extrato, Importar ▾** aberto.
7. **Fluxo diário**: Exportar ▾ aberto, e o diário com uma conta escolhida no filtro.
8. **Análise por categorias** (Acessar relatório avançado ▾).
9. **Fluxo mensal**: um grupo de categoria aberto e a tabela rolada até o fim (as últimas linhas).
10. **Visão de competência**: Mais filtros aberto, Ações ▾ de uma linha e a janela de "Editar lançamento(s)".
11. **Conciliação**: um par em que o Conta Azul já achou o lançamento sozinho; "Buscar lançamento" aberto;
    "Editar" de uma linha do banco; "Ver lançamentos arquivados".

F1 a F4 (saldo, extrato, transferência e fluxo diário) não dependem de nenhum deles. F9 a F11 (contas e
conciliação) já têm o principal; os itens 1 e 11 só acertam detalhes. Cada um só é preciso no
PR da sua parte.
