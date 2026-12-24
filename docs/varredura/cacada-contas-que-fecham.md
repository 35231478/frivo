# Caçada: as contas que têm de fechar (37ª volta, 24/12/2026)

Dois robôs andam ao acaso pelo sistema, com 60 operações de dinheiro, estoque, compras e OS. Depois de cada passo, conferem
41 contas que têm de fechar: a fatura e a cobrança dela, o saldo do produto e as movimentações, e assim por diante. Só na
cópia descartável da base de QA, com dados fictícios.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| W1 | A cobrança de uma fatura aceita outro valor e deixa de bater com a fatura e a nota | Abra a conta de uma fatura de R$ 1.480,00, toque em Editar e troque o valor | O valor vem travado, com o motivo: "O valor vem da fatura. Para mudar, cancele a fatura e gere outra." Vencimento, descrição e categoria continuam livres |
| W2 | A cobrança de fatura cancelada por engano não volta | Cancele a conta de uma fatura e toque em Ações, Reabrir lançamento: "A conta vem de fatura. Emita a fatura de novo." A fatura fica sem ter onde receber | Reabre, se a fatura está de pé e ainda cabe o valor. Com a fatura cancelada, continua recusando |
| W3 | A parcela cancelada por engano não volta | Cancele uma parcela de um lançamento parcelado e tente reabrir | Reabre, se o lançamento está de pé |
| W4 | Venda renegociada duas vezes aparece "Recebida" com R$ 0,00 recebido | Renegocie uma conta e depois renegocie a conta nova. Em Relatórios, Relação de vendas, o em aberto da venda some. Acontece também quando só uma parcela foi renegociada | O relatório segue a renegociação até a última conta: recebido, em aberto e vencido certos. Vale também para vendas por cliente, por vendedor e por item |
| W5 | Venda juntada com outra de fora do período fica com a dívida das duas | Renegocie juntas uma conta de novembro e uma de dezembro e veja as vendas de dezembro: o em aberto traz a dívida inteira | Cada venda fica com a parte dela, pelo saldo que foi renegociado |

## Conferido, e fecha

- Cerca de 2.500 passos ao acaso, com três robôs ao mesmo tempo: nenhum erro de servidor e nenhuma conta quebrada além de W1 e W2.
- Estoque: o saldo muda só pelo que foi movimentado. Compras: nada recebido ou devolvido além do pedido.
- Orçamento e OS: nunca faturados além do total, também em partes. Fatura: igual à soma dos itens.
- Vencidos: o mesmo número no Painel, nos Inadimplentes, na Posição de contas e nas Vendas por vendedor.
- Recebido no mês: o mesmo no Extrato e na Análise de recebimentos. Resultado do ano: o mesmo na DRE e nos Centros de custo.

## Decisão para o Edione

- **D-46: cancelar só a cobrança de uma fatura que está de pé.** Hoje é permitido, e a fatura fica sem ter onde receber.
  Recomendação: fazer como o Conta Azul, recusar e mandar cancelar a fatura; se o cliente não vai pagar, marcar perda. Até
  a decisão, continua permitido, e agora dá para reabrir (W2).
