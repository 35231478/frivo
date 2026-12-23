# Conferência dos números (22/12)

Uma empresa fictícia com três meses de movimento, de outubro a dezembro de 2026, foi calculada à mão e depois comparada
com o que o Frivo mostra em cada tela, relatório e arquivo. O "hoje" da conferência é 22/12/2026.

- **Os dados:** `tests/unit/helpers/empresa-conferencia.ts`. Tudo é lançado pelas mesmas funções que as telas usam.
- **A comparação:** `tests/unit/conferencia-numeros-pg.test.ts`. O número esperado é o desta planilha.

```
PG_TESTE_URL="postgresql://…local…" npx vitest run tests/unit/conferencia-numeros-pg
```

## 1. O movimento

### Contas

| Conta | Saldo inicial (01/10) | Observação |
|---|---:|---|
| Banco Fictício | 10.000,00 | |
| Caixa da loja | 500,00 | |
| Cartão Fictício | 0,00 | Fecha dia 25, vence dia 5 |

### Receitas

| | O que é | Valor | Competência | Vencimento | O que aconteceu |
|---|---|---:|---|---|---|
| R1 | Paga com encargos | 1.000,00 | 05/10 | 20/10 | 25/10: juros 12,34, multa 20,00, tarifa 2,50. Entram 1.029,84 |
| R2 | Paga com desconto | 2.000,00 | 31/10 | 31/10 | 31/10: desconto 50,00. Entram 1.950,00 |
| R3 | Recebida em parte | 1.500,00 | 10/11 | 10/11 | 12/11: 600,00 no Caixa. Faltam 900,00 |
| R4 | 3 parcelas | 1.000,00 | 15/11 | 15/11, 15/12, 15/01 | 333,33 + 333,33 + 333,34. A 1ª recebida |
| R5 | 3 parcelas, a última cancelada | 900,00 | 01/12 | 01/12, 01/01, 01/02 | Valem 600,00 |
| R6 | ISS 5% e IR 1,5% retidos | 10.000,00 | 30/11 | 22/12 | Retém 650,00. A cobrar 9.350,00 |
| R7 | Baixa estornada | 400,00 | 05/12 | 05/12 | Volta a ficar em aberto |
| R8 | Cancelada | 777,00 | 10/12 | 10/12 | Não entra em nada |
| R9 | Renegociada | 800,00 | 10/10 | 10/10 | Juros 40,00 e multa 16,00: 856,00 para 30/12 |
| R10 | Perda | 250,00 | 15/10 | 15/10 | |
| R11 | Rateio em 3 categorias | 100,00 | 31/12 | 31/12 | 33,34 + 33,33 + 33,33 |
| R12 | Recebida hoje | 123,45 | 22/12 | 22/12 | |

### Despesas

| | O que é | Valor | Vencimento | O que aconteceu |
|---|---|---:|---|---|
| P1 | Aluguel que se repete (4 meses) | 1.200,00 | dia 5 | Outubro e novembro pagos; dezembro vencido; janeiro a vencer |
| P2 | Paga com encargos | 500,00 | 05/11 | 10/11: juros 10,00 e multa 5,00. Saem 515,00 |
| P3 | Paga com desconto | 800,00 | 20/11 | Desconto 40,00. Saem 760,00 |
| P4 | Paga em parte | 1.000,00 | 15/12 | 15/12: 300,00. Faltam 700,00 |
| P5 | 3 parcelas, a primeira cancelada | 600,00 | 10/12, 10/01, 10/02 | Valem 400,00 |
| P6 | Duas compras no cartão | 370,50 | 10/11 e 27/11 | 250,00 na fatura de dezembro e 120,50 na de janeiro |
| P7 | Pagamento estornado | 90,00 | 30/12 | Volta a ficar em aberto |
| P8 | Cancelada | 333,00 | 12/12 | Não entra em nada |
| P9 | Rateio | 1.000,00 | 31/12 | Material 700,00 e Escritório 300,00 |
| P10 | Reembolso ao técnico | 85,40 | 12/12 | Pago pelo Caixa |

Transferências: 1.000,00 do Banco para o Caixa em 01/11; uma de 500,00 excluída; e a fatura de dezembro do cartão,
250,00, paga pelo Banco em 05/12.

### Operação (outra empresa, para não misturar os totais)

- **OS 1:** vendida por 999,99, dentro de uma obra. Material: 4 kg de gás a 50,00 e 2 kg a 60,00. Mão de obra 50,00 e
  despesa de campo 85,40. Um tubo de cobre lançado por engano foi desfeito depois de uma compra mais cara.
- **OS 2:** 1 kg de gás a 60,00, lançado às 23h30 de 30/11.
- **Comissão:** 5% de 999,99, liberada conforme o cliente paga.
- **Contrato:** 1.234,56 por mês, com reajuste de 5,5% no aniversário, em dezembro.

## 2. O esperado

### Saldo e dinheiro que entrou e saiu

| | Outubro | Novembro | Dezembro (até 22) |
|---|---:|---:|---:|
| Entradas | 2.979,84 | 933,33 | 123,45 |
| Saídas | 1.200,00 | 2.845,50 | 385,40 |
| Saldo no fim | 12.279,84 | 10.367,67 | 10.105,72 |

Saldo hoje: Banco 8.211,62, Caixa 2.014,60 e Cartão -120,50, no total 10.105,72. Projetado para 31/12 no extrato:
19.321,72. O extrato não soma ao projetado o que já venceu e não foi pago.

### Em aberto em dezembro

| | Vencidos | Vencem hoje | A vencer | Total em aberto |
|---|---:|---:|---:|---:|
| A receber | 1.033,33 | 9.350,00 | 956,00 | 11.339,33 |
| A pagar | 1.900,00 | 0,00 | 1.090,00 | 2.990,00 |

Todos os vencidos a receber, de qualquer mês: 1.933,33. De 1 a 30 dias, 1.033,33; de 31 a 60 dias, 900,00.

### Competência e DRE

| | Outubro | Novembro | Dezembro | Ano |
|---|---:|---:|---:|---:|
| Receita bruta | 4.050,00 | 12.500,00 | 1.223,45 | 17.773,45 |
| Impostos retidos | 0,00 | -650,00 | 0,00 | -650,00 |
| Custos e despesas | -1.200,00 | -2.870,50 | -3.775,40 | -7.845,90 |
| Juros e multas recebidos | 32,34 | 0,00 | 56,00 | 88,34 |
| Desconto obtido | 0,00 | 40,00 | 0,00 | 40,00 |
| Juros e multas pagos | 0,00 | -15,00 | 0,00 | -15,00 |
| Desconto concedido e tarifa | -52,50 | 0,00 | 0,00 | -52,50 |
| Perda (R10, decisão D-13) | | | 250,00 | 250,00 |
| Resultado | 2.829,84 | 9.004,50 | -2.745,95 | 9.088,39 |

O lançamento entra pelo valor dele, na competência dele. Juros, multa, desconto e tarifa entram na data da baixa, cada um
na categoria padrão dele. Os 56,00 de dezembro são os juros e a multa da renegociação da R9, feita em 22/12.

### Cards do contas a receber

| | Vencidos | Vencem hoje | A vencer | Recebidos | Perdas | Total |
|---|---:|---:|---:|---:|---:|---:|
| Outubro | 0,00 | 0,00 | 0,00 | 3.000,00 | 250,00 | 3.250,00 |
| Novembro | 900,00 | 0,00 | 0,00 | 933,33 | 0,00 | 1.833,33 |
| Dezembro | 1.033,33 | 9.350,00 | 956,00 | 123,45 | 0,00 | 11.462,78 |

A conta renegociada (800,00, de outubro) sai, e a parcela nova (856,00) entra em dezembro.

### Com filtro, em dezembro

| Filtro | Contas a pagar e extrato | Competência |
|---|---:|---:|
| Categoria Escritório | 390,00 (90,00 da P7 e 300,00 dos 1.000,00 da P9) | 790,00 (mais 400,00 da P5) |
| Categoria Instalação | 333,33 (300,00 da R5 e 33,33 dos 100,00 da R11) | |
| Centro Sede, a receber | 66,66 | 66,66 |
| Centro Sede, a pagar em aberto | 1.590,00 | |

### Parcela cancelada com imposto retido

10.000,00 com ISS de 5% e IR de 1,5%, em duas parcelas de 4.675,00. Cancelada uma: bruto 5.000,00, ISS 250,00, IR 75,00 e
4.675,00 a cobrar. Canceladas as duas: nada.

### Fluxo de caixa mensal

| | Outubro | Novembro | Dezembro | Saldo no fim de 2026 | Início de 2027 |
|---|---:|---:|---:|---:|---:|
| Previsto: receber | 3.000,00 | 1.833,33 | 11.462,78 | 19.375,21 | 19.321,72 |
| Previsto: pagar | 1.200,00 | 2.845,50 | 3.375,40 | | |
| Realizado | 1.779,84 | -1.912,17 | -261,95 | 10.105,72 | 10.105,72 |

O Previsto do ano soma as contas pelo valor delas. O de janeiro parte do projetado do extrato, que usa o que entrou de
fato. Por isso 19.375,21 e 19.321,72 são diferentes, e os dois estão certos.

### Relatórios

| Relatório | Esperado |
|---|---|
| Recebimentos de outubro | Principal 3.000,00; juros e multa 32,34; desconto 50,00; tarifa 2,50; recebido 2.979,84 |
| Pagamentos de novembro | Principal 2.870,50; juros e multa 15,00; desconto 40,00; pago 2.845,50 |
| Retenções de novembro | Bruto 10.000,00; ISS 500,00; IR 150,00; líquido 9.350,00 |
| Relação de contas de dezembro | Em aberto 8.349,33; a vencer -134,00; vence hoje 9.350,00; vencido -866,67; baixado -261,95 |
| Relação de contas de outubro | Baixado 1.779,84; perda 250,00 |
| DRE por centro de custo, dezembro | Campo -737,21; Sede -2.008,74; total -2.745,95 (com a perda de 250,00 do R10, D-13) |
| Margem da OS 1 e da obra | Receita 999,99; material 320,00; mão de obra 50,00; despesa 85,40; lucro 544,59 (54,5%) |
| Margem do contrato | 1.234,56 em novembro e 1.302,46 em dezembro: 2.537,02 |
| Comissão | 50,00: 16,67 em novembro e 33,33 em dezembro |
| Estoque | Gás 8 kg; cobre 30 m |

## 3. O que não batia

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 1 | Competência e DRE, receita de dezembro | 1.523,45 | 1.223,45 | A parcela cancelada continuava na receita |
| 2 | Competência e DRE, despesa de dezembro | 3.375,40 | 3.775,40 | Cancelar a 1ª parcela tirava o lançamento inteiro |
| 3 | Material da OS 1 em Margem | 290,00 | 320,00 | A Margem e a obra usavam custos diferentes para a mesma saída |
| 4 | Despesa paga em parte e cancelada | some | 300,00 | O pagamento saía do extrato e do saldo, como se o dinheiro não tivesse saído |
| 5 | Assistente de IA, recebido no mês | | | Somava conta cancelada e jogava para o mês seguinte o que entrou depois das 21h. O painel já não usa essa conta |
| 6 | Fluxo mensal de 2027, saldo anterior realizado | 19.321,72 | 10.105,72 | Usava o projetado como se já fosse dinheiro em conta |
| 7 | Fluxo mensal e análise, Material em dezembro | 2.085,40 | 1.785,40 | A conta rateada ia inteira para a primeira categoria |
| 8 | Filtro de categoria e de centro no extrato e na competência | não achava | acha | Só olhava a primeira linha do rateio |
| 9 | Assistente de IA, vencidos | 11.283,33 | 1.933,33 | A conta que vence hoje era listada como vencida |
| 10 | Card "Pagos" de dezembro | 85,40 | 385,40 | O pagamento parcial ficava fora, e os cards não somavam o Total |
| 11 | Card "Recebidos" de novembro | 333,33 | 933,33 | O mesmo, no contas a receber |
| 12 | Filtros por data do pagamento e do recebimento | | | O pagamento parcial não aparecia, e o recebimento da noite caía no dia seguinte |
| 13 | Extrato e competência: tela, impressão e planilha | Material | Material, Escritório | A conta rateada mostrava só a primeira categoria |

Nos cards, a referência é o Conta Azul: Vencidos, Vencem hoje, A vencer e Pagos somam exatamente o Total do período.
Com isso, a conta paga em parte aparece em dois cards: pelo que falta e pelo que já foi pago.

Os prints estão em `docs/financeiro/prints/numeros-*-antes-*` e `docs/financeiro/prints/numeros-*-depois-*`.

## 4. O que já estava certo

- Saldo igual em contas financeiras, painel inicial, extrato, fluxo diário, fluxo mensal e conciliação.
- Juros, multa, desconto, tarifa, estorno, perda, renegociação, transferência e fatura do cartão.
- Retenção, inadimplência por faixa de atraso, comissão, estoque e reajuste de contrato.
- Receber ou pagar a mesma conta em duas abas ao mesmo tempo: grava uma vez só.
- 23h de 31/12: tudo ainda é de dezembro. À meia-noite de Brasília, vira janeiro.
- Paginação: mudar de página não muda o total do filtro nem o do período.

## 5. Decisões de 22/12, como no Conta Azul

| | Decisão | Antes | Agora |
|---|---|---|---|
| 1 | Encargos na competência e na DRE | O pagamento com juros ou desconto mudava o valor da despesa; na receita, os encargos não entravam. Resultado de outubro: 2.850,00 | O lançamento fica pelo valor dele, e cada encargo entra na data da baixa, na categoria padrão dele. Resultado de outubro: 2.829,84 |
| 2 | Conta renegociada nos cards | Total de dezembro: 10.606,78, com 856,00 a mais na soma dos outros cards | Total de dezembro: 11.462,78, igual à soma dos outros cards |
| 3 | Imposto da parcela cancelada | 650,00 | 325,00, com uma das duas parcelas cancelada |
| 4 | Filtro de categoria ou centro na conta rateada | A P9 aparecia por 1.000,00 em Escritório | Aparece por 300,00. O valor da conta está na dica do valor e no detalhe |

Como cada regra funciona nos casos menos comuns:

- **Sem categoria padrão configurada:** o encargo usa a categoria do plano com o nome sugerido em Configurações. Se ela não
  existir, a DRE mostra uma linha própria para ele.
- **Baixa estornada:** os encargos dela saem.
- **Renegociação:** os juros, a multa e o desconto combinados entram no dia da renegociação.
- **Conta renegociada que já tinha recebido uma parte:** essa parte continua em Recebidos e no Total.
- **Saldo do extrato:** continua o da conta inteira, com filtro ou sem.
- **Visão de caixa da DRE:** não mudou. A baixa inteira fica na categoria da conta.

O que fica fora desta conferência: a conta dada como perda na DRE (D-13, em outra sessão) e o faturamento do painel inicial
por competência ([PR #1300](https://github.com/35231478/frivo/pull/1300)).
