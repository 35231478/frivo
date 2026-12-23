# Um contrato por 14 meses (relógio simulado)

Teste: `tests/unit/contrato-14-meses-pg.test.ts`. Ele usa as rotas de verdade, um PostgreSQL real e dados fictícios. O relógio
vai de 05/01/2027 a 03/03/2028.

O teste cobra o mês que acabou no dia 3 do mês seguinte, que é a competência padrão do Faturar o mês. A nota é registrada e
a conta é paga no mesmo dia, salvo nos casos abaixo.

## Roteiro e números

| Competência | O que aconteceu | Cobrado | Recebido em |
|---|---|---|---|
| 01/2027 | contrato de R$ 1.000, vigência jan a dez/2027, reajuste de 10% ligado | 1.000,00 | 03/02 |
| 02/2027 | normal | 1.000,00 | 03/03 |
| 03/2027 | aditivo em 15/03 ("todas as próximas") para R$ 1.200 | 1.200,00 | 03/04 |
| 04/2027 | normal | 1.200,00 | 03/05 |
| 05/2027 | falta de pagamento: vencido no painel e nos inadimplentes | 1.200,00 | 20/07, com R$ 52 de multa e juros |
| 06/2027 | suspenso em 20/06, antes de faturar junho | 1.200,00 | 20/07 |
| 07/2027 | suspenso o mês todo | nada | não houve |
| 08 a 11/2027 | volta a Ativo em 05/08 | 1.200,00 por mês | dia 3 do mês seguinte |
| 12/2027 | renovado em 15/12 até dez/2028 | 1.200,00 | 03/01/2028 |
| 01/2028 | reajuste de 10% aplicado em 02/01 | 1.320,00 | 03/02 |
| 02/2028 | encerrado em 14/02: proporcional de 14 de 29 dias, só nesta parcela | 637,24 | 03/03 |
| 02/2028 | multa de rescisão: 20% do que faltava, receita avulsa em Multas recebidas | 2.640,00 | 24/02 |

Os totais:

- Cobrado nas mensalidades: R$ 14.757,24, em 13 competências.
- Multa de rescisão: R$ 2.640,00.
- Recebido no fluxo de caixa: R$ 17.449,24. São as mensalidades, a multa e os R$ 52 de encargos.

O teste confere:

- Cada competência tem uma cobrança e uma fatura. Nenhuma sai em dobro.
- Só julho/2027 fica sem cobrança, porque o contrato estava suspenso.
- A Receita bruta da DRE de competência de cada mês é a cobrança daquela competência.
- A multa de rescisão aparece em Outras receitas de fevereiro/2028.
- O fluxo de caixa realizado, o painel e os inadimplentes batem com as contas.

## Defeitos achados e corrigidos

1. **O mês em que o contrato parava não era cobrado.**
   - O que acontecia: ao sair de Ativo (suspender, encerrar), o Frivo cancelava todas as previsões em aberto, inclusive a do
     mês corrente e as de meses passados ainda não faturados. O Faturar o mês só lista contratos ativos.
   - Consequência: junho/2027 e fevereiro/2028 nunca seriam cobrados. O Faturar o mês ainda dizia "Nada a faturar... Os
     contratos do mês já foram cobrados".
   - O que mudou: como no Conta Azul, a parcela atual fica e só as dos meses seguintes saem. O aviso antes de confirmar diz o
     que sai e o que fica. O Faturar o mês e o "Gerar medições do mês" passam a listar o contrato suspenso ou encerrado
     enquanto ele tiver a previsão daquela competência em aberto.
   - O que não mudou: Cancelado continua cancelando todas as previsões.
   - Fatura cancelada: se a fatura dessa competência for cancelada, a cobrança volta a ser previsão, para ser faturada de novo.
2. **A DRE de competência punha a mensalidade no mês da fatura.**
   - O que acontecia: a cobrança do contrato não tem data de competência, e a DRE usava o vencimento. Ao faturar o mês que
     acabou, o vencimento da fatura é o dia da fatura (QA-34).
   - Consequência: janeiro caía em fevereiro e dezembro/2027 ia para janeiro/2028. Julho, suspenso, aparecia com receita e
     agosto aparecia vazio.
   - O que mudou: a receita do contrato vale pelo mês de referência (refAno/refMes), como a despesa recorrente já valia. A
     mudança vale para a DRE, a Visão de competência, a Margem, as Vendas e as Retenções.

## Comparação com o Conta Azul (contrato e venda recorrente)

| Ponto | Conta Azul | Frivo | |
|---|---|---|---|
| Cobrança mensal | uma venda por parcela, no dia da geração | uma previsão por competência; a cobrança sai no Faturar o mês | Igual no resultado |
| Aditivo no meio do mês | "editar todas as próximas vendas": as previstas mudam, a já gerada fica, sem proporcional | "Todas as próximas": março, ainda não faturado, já vai com o valor novo, sem proporcional | Igual |
| Reajuste | percentual, a partir da competência escolhida, nunca retroativo | percentual, a partir da competência em que é aplicado, nunca retroativo; dezembro, não faturado, ficou com o valor antigo | Igual no efeito; no Frivo a competência é a do aniversário |
| Renovar e reajustar juntos | o reajuste vale a partir da primeira venda depois da renovação | só vai junto se o aniversário já chegou; senão, aplica-se no aniversário | Diferente |
| Falta de pagamento | gestão de inadimplentes; recebimento com juros e multa | vencido no painel e nos inadimplentes; recebimento com juros e multa (entram no caixa) | Igual |
| Suspensão e volta | não existe; para parar, encerra; para voltar, cria outro contrato | suspende e volta; o mês em que parou é cobrado; os meses parado, não; na volta, do mês corrente em diante | Diferente (o Frivo tem a mais) |
| Encerramento | as vendas depois da parcela atual são excluídas | a parcela atual e as anteriores não faturadas ficam; as seguintes saem (corrigido aqui) | Igual (antes era Diferente) |
| Proporcional | não calcula; edita-se o valor só da venda prevista | não calcula; edita-se o valor só desta parcela | Igual |
| Multa de rescisão | não tem campo; lança-se uma venda avulsa | não tem campo; lança-se uma receita avulsa (Multas recebidas) | Igual |
| Reativar encerrado | não pode; cria-se outro contrato | pode voltar a Ativo | Diferente |
| DRE | pela data da venda (a data da parcela) | pelo mês de referência da cobrança (corrigido aqui) | Igual (antes era Diferente) |

## Para decidir (não mudei)

- **D5: Encerrar com proporcional e multa.** Hoje é manual, como no Conta Azul. O modal de Encerrar poderia sugerir o
  proporcional dos dias usados e lançar a multa.
- **D-03: encargos na competência.** Multa e juros de atraso entram no fluxo de caixa, mas não na DRE de competência. É
  decisão já registrada em `docs/financeiro/conferencia-numeros.md`.
- **Vencimento da fatura do mês que acabou.** O vencimento da competência é o dia do cliente no próprio mês. Faturado no mês
  seguinte, ele já passou e a fatura nasce vencendo no dia (QA-34). Quem fatura assim pode usar dias após o faturamento no
  contrato.

## Prints

Estão em `docs/prints/contrato-14-meses/`, nas larguras 1440 e 390, antes e depois:

1. DRE de 2027.
2. Modal de Encerrar.
3. Faturar o mês de dezembro/2026 depois de encerrar.
