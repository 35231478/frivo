# Roteiro da virada: Conta Azul e Field Control para o Frivo

Termofrio, fevereiro de 2027. **Último dia nos sistemas antigos: domingo, 31/01. Primeiro dia no Frivo: segunda, 01/02.**

Ensaiado em 22/12/2026 na base local, com uma empresa fictícia do mesmo tamanho: 190 clientes, 260 fornecedores, 39 contratos, 200 produtos, 16 colaboradores, 640 equipamentos, 938 contas a receber, 1.450 contas a pagar e 3 contas com saldo. Os 23 totais bateram com as planilhas de origem. Os tempos de sistema abaixo foram medidos; os tempos de pessoa são estimativas.

## Quem faz

| Papel | Quem | Responde por |
|---|---|---|
| **F** Financeiro | quem cuida do Conta Azul | exportar e conferir o financeiro, saldos, coluna Contrato |
| **O** Operação | quem cuida do Field | exportar cadastros, equipamentos, contratos e estoque |
| **S** Suporte Frivo | quem conduz a implantação | importar, corrigir planilhas de erros, numeração, PlugNotas |
| **D** Diretoria | quem decide | dar o OK da conferência e da ativação dos contratos |

## Antes do dia

| Quando | O quê | Quem | Tempo |
|---|---|---|---|
| até 29/01 | No Conta Azul, encerrar as **vendas recorrentes a partir de fevereiro**. Até janeiro quem cobra é o Conta Azul; de fevereiro em diante, o Frivo. | F | 30 min |
| até 29/01 | Anotar o **último RPS/NFS-e** emitido pelo Conta Azul (número e série). | F | 5 min |
| até 29/01 | Anotar o **último número de OS** do Field (se a Termofrio quiser continuar a sequência). | O | 5 min |
| 31/01, fim do dia | Contar o estoque (planilha de produtos com a coluna Estoque). | O | conforme o estoque |

## O dia: segunda, 01/02

| Hora | Passo | Quem | Tempo |
|---|---|---|---|
| 07:00 | **Exportar** do Conta Azul: pessoas, produtos, serviços, categorias, centros, contas a receber e a pagar (todas, inclusive as recebidas e pagas). Do Field: colaboradores, equipamentos, contratos. | F, O | 45 min |
| 07:45 | **Saldos:** anotar o saldo do extrato de cada conta no **fim de 31/01**. Na planilha de contas, esse valor com a data **01/02/2027**. Não use o saldo inicial que vem do Conta Azul (é o de quando a conta foi aberta: o Frivo avisa na prévia). | F | 15 min |
| 08:00 | **Coluna Contrato:** na planilha de contas a receber, preencher o número do contrato (ex.: CT-101) em cada mensalidade de contrato, pelo menos nas de **janeiro** e nas que estão em aberto. É ela que impede o Frivo de cobrar de novo. Uma por contrato e mês: um adicional do mesmo mês fica sem a coluna. | F | 30 min |
| 08:30 | **Importar, nesta ordem** (Configurações › Implantação). Em cada uma: prévia, ler os avisos, gravar. Linha com erro: baixar a planilha de erros, corrigir e mandar de novo. | S | 15 min de pessoa; 1,5 min de sistema |
| | 1. Contas com saldo, categorias, centros de custo | | 1 s |
| | 2. Pessoas: a mesma planilha em Clientes e depois em Fornecedores (quem é só fornecedor não vira cliente) | | 2 s |
| | 3. Serviços, produtos, estoque (a mesma planilha de produtos: o código antigo acha o produto) | | 1 s |
| | 4. Colaboradores, equipamentos | | 1 s |
| | 5. Contratos: entram **suspensos**, sem cobrar nada | | 1 s |
| | 6. Contas a receber, depois contas a pagar. Planilha grande grava em partes: mande o mesmo arquivo de novo até acabar (o que já entrou fica de fora) | | 85 s |
| 08:45 | **Conferência** (tabela abaixo). Qualquer diferença: achar a linha antes de seguir. | F, S | 45 min |
| 09:30 | **OK da conferência.** Daqui para trás, tudo se desfaz em minutos. | D | |
| 09:30 | **Numeração** (Configurações › Numeração): OS a partir do último do Field + 1, se for o caso. Contratos já continuam sozinhos (o próximo é o maior importado + 1). **PlugNotas:** próximo RPS = último do Conta Azul + 1. | S, F | 15 min |
| 09:45 | **Ativar os contratos**, um a um, pela tela do contrato: conferir valor, dia, NFS-e e boleto, e ativar. | S, D | 1 h 20 (39 × 2 min) |
| 11:05 | Ver o resultado da rotina no painel de contratos: os meses ligados aparecem como "Já cobrado na conta CR-…". | S | 10 min |

Fim previsto: **11:15**.

## Conferência: o que comparar

| No sistema antigo | No Frivo | Ensaio |
|---|---|---|
| Nº de clientes e de fornecedores | resultado de cada importação | 190 e 260 |
| Nº de contratos e soma das mensalidades | Contratos | 39 e R$ 49.374,00 |
| A receber em aberto: quantidade e R$; vencido em R$ | Implantação › Financeiro | 130 · R$ 222.347,00; R$ 111.201,00 |
| A pagar em aberto: quantidade e R$ | Implantação › Financeiro | 129 · R$ 263.930,20 |
| Saldo de cada banco no fim de 31/01 (extrato) | Implantação › Financeiro, "Saldo das contas hoje" | R$ 61.757,87 |
| Linhas com a coluna Contrato preenchida | Implantação › Financeiro, "Mensalidades ligadas a contrato" | 518 |
| Soma do estoque contado | Estoque | 2.400 un. |

Os recebimentos e pagamentos de antes de 01/02 entram com a data deles e **não mexem no saldo** (o saldo vale de 01/02 em diante).

## Como voltar atrás

- **Até ativar os contratos:** Implantação › Importações › Desfazer, da última para a primeira. No ensaio, desfazer 938 contas a receber levou 19 s e 1.450 contas a pagar, 24 s. Cada lote mostra antes o que sai e o que fica. Desfeito, o mesmo arquivo corrigido pode ser importado de novo.
- **Conta Azul e Field continuam ligados** (só consulta) até o OK da conferência. Se a virada for adiada, nada se perdeu: o dia seguinte recomeça do passo 07:00.
- **Depois de ativar:** suspender o contrato pela tela e cancelar a medição que a rotina gerou. Atenção: a medição que pede aprovação manda e-mail ao cliente. Por isso a ativação é o último passo, depois do OK.

## O que fica no sistema antigo

- **Field:** histórico de OS, fotos, assinaturas e checklists das OS antigas. Manter acesso de consulta por 6 meses.
- **Conta Azul:** NFS-e já emitidas (baixar XML e PDF de 2026 e janeiro), conciliações e relatórios até janeiro, anexos e comprovantes. Boletos já emitidos pelo Conta Azul continuam válidos no banco; a baixa no Frivo entra pela conciliação do extrato.
- **Mensalidades:** até janeiro, do Conta Azul (entram no Frivo como contas, ligadas ao contrato). A partir de fevereiro, do Frivo.

## O que o ensaio corrigiu

1. **Cobrança em dobro na ativação.** As mensalidades vindas do Conta Azul não se ligavam ao contrato: ativado, o contrato cobrava o mês de novo e pedia aprovação ao cliente (37 cobranças em dobro no ensaio). Agora a planilha de contas a receber tem a coluna **Contrato**: a receita fica ligada ao contrato e ao mês, e a rotina e o painel tratam o mês como cobrado. No ensaio refeito: dezembro e janeiro, 0 cobranças novas; fevereiro, 37.
2. **Estoque pela planilha do Conta Azul.** O código antigo (P0001) não achava o produto. Agora acha pelo código de origem.
3. **Produtos só com "Descrição".** A planilha sem coluna de nome exigia ligar a coluna à mão. Agora a descrição vira o nome.
4. **Função "Auxiliar" do Field** era recusada. Agora entra como técnico de campo (também: ajudante, instalador; financeiro e comercial como administrativo).
5. **Saldo inicial antigo** passava calado. Agora a prévia avisa e diz qual saldo usar.
6. **Conferência:** a etapa Financeiro da Implantação mostra os totais em R$ para comparar (só para quem vê o financeiro).
