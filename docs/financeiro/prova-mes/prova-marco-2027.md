# Prova dos relatórios: março de 2027

Um mês só, de uma empresa fictícia, com todos os casos:

- retenção, desconto, juros e multa;
- perda, estorno e baixa parcial;
- transferência e cartão;
- contas que mudam de mês entre caixa e competência.

O mês foi calculado à mão numa planilha e comparado, linha a linha, com o que cada relatório do Frivo mostra. O "hoje"
da prova é 20/03/2027, às 12h de Brasília.

- **A planilha:** `prova-marco-2027.xlsx`, nesta pasta. A aba Lançamentos tem o que aconteceu. Cada número das outras
  abas é uma fórmula sobre ela, e nada foi copiado do Frivo. A aba Regras diz que regra cada conta usa.
- **Como a planilha é gerada:** pelo script `gerar_planilha.py`, nesta pasta. O LibreOffice recalcula e grava os valores.
- **A empresa:** `tests/unit/helpers/empresa-prova-mes.ts`. Tudo é lançado pelas mesmas funções que as telas usam.
- **A comparação:** `tests/unit/prova-mes-pg.test.ts`. O teste lê os valores da planilha e compara com cada relatório.
  Primeiro, ele confere se a planilha e o banco têm as mesmas contas, com o mesmo valor, competência e vencimento.

```
PG_TESTE_URL="postgresql://…local…" npx vitest run tests/unit/prova-mes-pg
python3 docs/financeiro/prova-mes/gerar_planilha.py
```

## 1. O mês

Contas financeiras:

- **Banco Fictício:** 20.000,00 em 01/03.
- **Caixa da loja:** 1.000,00 em 01/03.
- **Cartão Fictício:** fecha no dia 25 e vence no dia 5. Chega a março devendo 300,00, de uma compra de fevereiro.

### Receitas

| | Caso | Valor | Competência | Vencimento | O que aconteceu |
|---|---|---:|---|---|---|
| R1 | Retenção | 9.350,00 | 05/03 | 15/03 | Nota de 10.000,00 com ISS 5% e IR 1,5% retidos. Recebida em 15/03 |
| R2 | Desconto | 2.000,00 | 03/03 | 10/03 | Recebida em 10/03 com 100,00 de desconto: entram 1.900,00 |
| R3 | Juros e multa | 1.500,00 | 01/03 | 05/03 | Recebida em 12/03 com 15,00 de juros e 30,00 de multa: entram 1.545,00 |
| R4 | Perda | 800,00 | 02/03 | 04/03 | Dada como perda hoje |
| R5 | Estorno | 600,00 | 06/03 | 08/03 | Recebida em 08/03 e estornada: volta a ficar em aberto |
| R6 | Parcial | 3.000,00 | 10/03 | 15/03 | 1.200,00 recebidos no Caixa em 16/03; faltam 1.800,00 |
| R7 | A vencer | 2.500,00 | 20/03 | 30/03 | |
| R8 | Vence hoje | 700,00 | 18/03 | 20/03 | |
| R9 | De fevereiro | 1.100,00 | 25/02 | 05/03 | Recebida em 05/03 |
| R10 | Vence em abril | 1.800,00 | 19/03 | 10/04 | |

### Despesas

| | Caso | Valor | Competência | Vencimento | O que aconteceu |
|---|---|---:|---|---|---|
| P1 | Aluguel | 3.000,00 | 01/03 | 05/03 | Pago em 05/03 |
| P2 | Juros e multa | 1.000,00 | 01/03 | 10/03 | Pago em 15/03 com 20,00 de juros e 20,00 de multa: saem 1.040,00 |
| P3 | Desconto | 2.000,00 | 04/03 | 20/03 | Pago antes, em 12/03, com 60,00 de desconto: saem 1.940,00 |
| P4 | Parcial | 1.500,00 | 08/03 | 18/03 | 500,00 pagos em 18/03; faltam 1.000,00 |
| P5 | Estorno | 400,00 | 10/03 | 11/03 | Pago em 11/03 e estornado: volta a ficar em aberto |
| P6a | Cartão | 300,00 | 20/02 | 20/02 | Compra de fevereiro; a fatura de março é paga pelo Banco em 05/03 |
| P6b | Cartão | 450,00 | 10/03 | 10/03 | Compra de março; vai para a fatura de abril |
| P7 | A vencer | 900,00 | 15/03 | 25/03 | |
| P8 | De fevereiro | 700,00 | 20/02 | 03/03 | Paga em 03/03 |
| P9 | Pelo Caixa | 150,00 | 14/03 | 14/03 | Paga em 14/03 |
| P10 | Vence hoje | 250,00 | 20/03 | 20/03 | |

Transferências: 2.000,00 do Banco para o Caixa em 02/03, e a fatura do cartão, 300,00, paga pelo Banco em 05/03.

## 2. O que a planilha calcula e o que o Frivo mostra

Todas as linhas abaixo bateram, linha a linha.

| Relatório | Onde a planilha calcula | Março |
|---|---|---|
| Saldo das contas | Contas | Banco 24.415,00; Caixa 4.050,00; Cartão -450,00; total 28.015,00 |
| Extrato, baixas a baixa | Caixa | Entraram 15.095,00 e saíram 7.780,00, em 12 baixas |
| Visão de caixa (DRE pelo caixa) | DRE | Receita 15.095,00; custos -3.040,00; despesas -4.740,00; resultado 7.315,00 |
| DRE por competência | DRE | Receita bruta 22.900,00; retenções -650,00; custos -4.100,00; despesas -6.350,00 (com a perda de 800,00); receitas financeiras 105,00; despesas financeiras -140,00; resultado 11.765,00 |
| DRE por centro de custo | DRE por centro | Campo 17.355,00; Sede -5.590,00 |
| Competência, linha a linha (contas e encargos) | Competência | Receitas 22.355,00; despesas -9.790,00; total 12.565,00 |
| Fluxo de caixa diário, dia a dia | Fluxo diário | Começa em -300,00; termina em 30.065,00 com o que ainda vence até 31/03 |
| Fluxo de caixa mensal | Fluxo mensal | Previsto: recebe 20.750,00 e paga 10.330,00. Realizado: recebe 15.095,00 e paga 7.780,00 |
| Contas por vencimento (relação de contas) | Por vencimento | Em aberto 3.050,00; a vencer 1.600,00; hoje 450,00; vencido 1.000,00; baixado 7.315,00; perda 800,00 |
| Cards de Contas a receber | Cards e totais | Vencidos 2.400,00; hoje 700,00; a vencer 2.500,00; recebidos 15.150,00; perda 800,00; total 21.550,00 |
| Cards de Contas a pagar | Cards e totais | Vencidos 1.400,00; hoje 250,00; a vencer 900,00; pagos 7.780,00; total 10.330,00 |
| Recebimentos e pagamentos | Cards e totais | Recebido: parcela 15.150,00 + juros 15,00 + multa 30,00 − desconto 100,00 = 15.095,00 |
| Retenções na fonte | Cards e totais | ISS 500,00; IR 150,00 |
| Inadimplentes e posição por cliente | Cards e totais | Vencido 2.400,00: Condomínio 600,00 e Clínica 1.800,00 |

### Por que caixa e competência dão resultados diferentes

A aba Ponte explica, conta a conta, a diferença de -4.450,00 entre os 11.765,00 da competência e os 7.315,00 do caixa:

- O que é de março mas não entrou: R5, R6 (parte), R7, R8 e R10.
- O que é de fevereiro e entrou ou saiu em março: R9 e P8.
- O que é de março mas não saiu: P4 (parte), P5, P7 e P10.

Juros, multa e desconto não mudam o resultado, porque aqui a conta e a baixa são do mesmo mês. Na competência, eles são
receitas e despesas financeiras, na data da baixa; no caixa, mudam o dinheiro que entrou ou saiu.

A retenção não muda o resultado: o caixa recebe o líquido, e a competência mostra o bruto menos a retenção.

A perda também não muda: na competência, a receita e a perda se anulam no mesmo mês. No caixa, o dinheiro nunca entrou.

A última linha da aba confere que a competência mais as diferenças dá o caixa, com diferença zero.

## 3. O que não batia

Nenhum relatório estava errado. A primeira versão desta planilha seguia a regra antiga (D-03), em que os encargos da
receita não entravam na competência e os da despesa mudavam o valor da conta. Em 22/12 a regra mudou, como no Conta Azul:
a conta entra pelo valor dela e cada encargo entra na data da baixa. A planilha foi refeita com essa regra, também só com
fórmulas sobre os lançamentos, e os 13 casos do teste bateram.

## 4. Regras que a prova deixa à vista, para decidir

Nenhuma é defeito: todas seguem decisões já tomadas. A planilha deixa claro onde cada uma pesa.

- **Encargos na Visão de caixa.** Ficam na categoria da própria conta (Manutenção, Instalação, Escritório, Material). Na
  competência, vão para Receitas e Despesas financeiras. O resultado é o mesmo; a linha em que aparecem, não.
- **Previsto do fluxo mensal.** Receita e despesa são tratadas de modos diferentes:
  - a receita entra pelo valor da conta, de 20.750,00;
  - a despesa entra pelo que foi pago, de 10.330,00, já com os encargos;
  - o diário só projeta o que ainda vai vencer;
  - por isso o previsto do mensal, de 31.120,00, e o do diário, de 30.065,00, são diferentes, e a aba Fluxo diário
    mostra a conta.
- **Cards de Contas a receber.** O card Recebidos soma a parcela (15.150,00), e não o dinheiro (15.095,00), para os
  cards somarem o Total, como no Conta Azul. Em Contas a pagar, o card Pagos é o dinheiro, porque a conta paga já vale o
  que saiu.
