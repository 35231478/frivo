# Conferência de números na virada de 2026 para 2027

Empresa fictícia com novembro, dezembro e janeiro, calculada à mão antes e comparada com cada tela, arquivo e com a
Frivo IA. "Hoje" é 20/01/2027. Novembro e dezembro estão fechados.

- Base: `tests/unit/helpers/empresa-virada-2027.ts` (tudo pelas rotas das telas, com o relógio andando).
- Prova: `PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/conferencia-virada-2027-pg`

## O movimento

| Item | O que acontece |
|---|---|
| Folha | Ana 3.000,00 e Bia 2.000,00 (CLT), Caio com pró-labore de 5.000,00. FGTS 8%, INSS 20%, provisão de 13º |
| Vale-alimentação | Ana 400,00 no cartão; Bia 300,00 pago direto |
| Adiantamentos | Ana 1.000,00 em 10/11, em 3 meses; Bia 500,00 em 15/12, em 1 mês |
| Bônus | Bia, 200,00 em dezembro |
| Contrato mensal | 1.250,00; novembro recebido com desconto de 50,00; dezembro faturado em janeiro; janeiro ainda previsto |
| Recorrentes | Aluguel de 1.800,00 (12 vezes) e receita de 250,00 (6 vezes) |
| Parcelados excluídos | Receita de 3.000,00 e despesa de 900,00, em três vezes: não contam em lugar nenhum |
| Outras receitas | 700,01 com rateio; 1.000,00 em três; 600,00 recebida e estornada; 400,00 perdida; 900,00 recebida em parte, com juros de 5,00; 2.000,00 em 31/12, recebida com tarifa de 3,90 |
| Outras despesas | 77,77; 100,01 com rateio, paga em parte; 1.000,00 em três, a primeira paga em 01/01/2027 com 15,00 de juros e multa |
| Último dia do ano | Perda às 22h30 e recebimento de 333,33 às 23h30 de Brasília, quando já é 2027 em UTC |
| Transferência | 500,00 do banco para o caixa, em 31/12 |

## A folha, pessoa por pessoa

| Conta | Novembro | Dezembro |
|---|---:|---:|
| Ana, salário menos o adiantamento do mês (333,33 e 333,34) | 2.666,67 | 2.666,66 |
| Bia, salário mais bônus menos o adiantamento | 2.000,00 | 1.700,00 |
| Caio, pró-labore | 5.000,00 | 5.000,00 |
| FGTS (8% de 5.000,00 e de 5.200,00) | 400,00 | 416,00 |
| INSS (20%) | 1.000,00 | 1.040,00 |
| Vale-alimentação no cartão e direto | 700,00 | 700,00 |

## O esperado por mês

| Número | Novembro | Dezembro | Janeiro |
|---|---:|---:|---:|
| Recebido | 1.283,35 | 2.083,43 | 2.101,10 |
| Pago | 2.877,77 | 14.116,67 | 9.015,00 |
| Saldo no fim (janeiro: hoje) | 19.405,58 | 7.372,34 | 458,44 |
| Receitas na competência | 3.200,01 | 5.400,00 | 1.500,00 |
| Despesas na competência | 14.644,44 | 14.922,67 | 1.800,00 |
| Juros, multa, desconto e tarifa | 0,00 | -50,00 | -13,90 |
| Perdas (só na DRE) | 0,00 | -400,00 | 0,00 |
| Resultado da DRE | -11.444,43 | -9.972,67 | -313,90 |
| Pagamentos sem comprovante | 3 | 10 | 4 |

Vencido em 20/01/2027: 2.599,90 a receber e 3.250,01 a pagar.

## Onde foi conferido

- Caixa: Extrato e arquivo, Fluxo diário, Fluxo mensal e arquivo, Análise por categorias, Recebimentos e pagamentos, Relação de contas, Painel financeiro, Visão de caixa e arquivo, Contas financeiras, Painel inicial e Frivo IA.
- Competência: Competência e arquivo, DRE e arquivo, DRE por centro de custo e arquivo, Análise por centros, Relação de vendas, Gráfico de vendas e Frivo IA.
- Em aberto e vencido: as duas listas e as planilhas, Posição de contas, Relação de contas, Painel inicial, Painel financeiro, portal do cliente e Frivo IA.
- Fechamento do mês: contagem e comprovantes do pacote; exclusão recusada no mês fechado.

## O que não batia

| Número | Como estava | Como fica |
|---|---|---|
| Pagamento de 01/01/2027 no Fechamento do mês | Contava em dezembro (11) e faltava em janeiro (3) | Dezembro 10, janeiro 4, como no Extrato |
| Adiantamento de salário na DRE por centro | Sem centro de custo | O centro do salário na configuração da folha |
| Conta da NFS-e recebida e despesa pela Frivo IA | Sem o centro padrão do fornecedor | Com o centro padrão, como na compra |
| "Faturado no mês" da Frivo IA | 250,00, descrito como o Gráfico de vendas (1.500,00) | As duas contas, cada uma com o nome certo |

Cada linha tem o próprio PR. Os três últimos valem para o que nasce dali em diante.
