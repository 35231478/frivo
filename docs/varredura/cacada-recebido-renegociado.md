# Caçada de defeitos: dinheiro da renegociação e cobrança do mês do contrato (29ª volta)

Base de QA, com cliente, obra, fatura e contratos fictícios apagados no fim. Varridos: os lugares que somam o recebido de uma origem (obra, fatura, contrato, comissão), Faturamento de contratos, ações em lote do extrato, importações, relatórios personalizados, folha, inadimplentes e perfis de cadastro.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| R1 | O "Recebido" da obra e da medição não via o dinheiro da conta renegociada | Obra com medição faturada de R$ 20.000 › renegociar a conta › receber R$ 12.000 da nova › obra › Medições: Recebido R$ 0,00 | R$ 12.000,00, na obra, na medição, e na lista de obras |
| R2 | A fatura com a conta renegociada mostrava tudo a receber | Fatura de R$ 3.000 › renegociar › receber R$ 1.800 da nova › abrir a fatura: A receber R$ 3.000,00 | A receber R$ 1.200,00 e Recebido R$ 1.800,00 |
| R3 | O "Histórico por ano" do contrato não fechava: a mensalidade renegociada entrava no Total e sumia do Recebido e do A receber | Contrato com 3 mensalidades de R$ 600, 2 recebidas › renegociar a 3ª e receber R$ 400: 1.200 recebido, 0 a receber | 1.600 recebido e 200 a receber |
| R4 | A comissão da mensalidade sem fatura não era liberada quando a conta tinha sido renegociada ou parcelada | Contrato com comissão sobre as mensalidades › renegociar (ou parcelar) a mensalidade, sem fatura › receber › Comissões | Libera sobre o que entrou, no mês em que entrou. Com fatura já era assim |
| R5 | O Faturamento de contratos mostrava o valor de hoje do contrato, e não a cobrança do mês | Reajustar de R$ 500 para R$ 600 a partir de janeiro › Faturamento de contratos › dezembro: R$ 600, e a fatura sai por R$ 500 | R$ 500 em dezembro e R$ 600 em janeiro, também nos cartões, na exportação e no relatório. O valor combinado só para uma parcela também vale |
| R6 | O "Total recebido" do Relatório da obra ignorava o período escolhido, e também o dinheiro da conta renegociada | Obra com a opção de mostrar medições e recebido › R$ 5.000 recebidos em outubro e R$ 12.000 em dezembro, por uma renegociação › Relatório para o cliente, de 01/12 a 31/12: R$ 5.000,00 | R$ 12.000,00: só o que entrou no período, também pela renegociação. As medições já seguiam o período |

## O que confere

- A regra da renegociação é uma só: o que entrou na conta nova é repartido pelo saldo de cada conta renegociada nela, no máximo o saldo que ela tinha. Vale à vista, em parcelas, várias contas juntas e renegociada de novo.
- Juros e multa da renegociação não contam como recebido da obra, da fatura nem do contrato. O desconto dado aparece como diferença entre o Total e o Recebido.
- "Informar recebimento" na fatura renegociada continua recusado, com a orientação de receber na renegociação.

## Registrado, sem mudança

- A comissão de mensalidade que não tinha sido liberada por causa do R4 é liberada no próximo fechamento ou ao abrir o extrato, no mês em que o dinheiro entrou.

## Lido, sem defeito

Ações em lote do extrato, desfazer da conciliação, importação de despesas, receitas e documentos por e-mail, relatórios personalizados, histórico do orçamento, lançamentos da folha, inadimplentes, exclusão e perfis de cadastro, DRE e centros de custo, custo real e diário da obra, compra dos faltantes e trava de tabela de preços.
