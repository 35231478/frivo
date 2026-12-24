# Caçada: fazer e desfazer (36ª volta, 24/12/2026)

Um robô tira uma foto do banco, faz a operação, desfaz e compara: o que sobrar diferente é suspeito. Só na cópia
descartável da base de QA, com dados fictícios.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| Z1 | Fatura paga e estornada fica presa, sem nota possível | Fatura aprovada e sem nota: informe o recebimento e estorne. Ao emitir, a tela diz "precisa estar aprovada. Hoje está Aprovada", e o Registrar nota some do menu | Volta a "Liberada", com o Emitir nota. Se o cliente exige o pedido de compra e ele não chegou, volta a esperar pelo pedido |
| Z2 | Mensalidade recebida e estornada some do Faturar o mês | Receba a mensalidade prevista de um contrato e estorne: o contrato deixa de aparecer naquele mês, como se já tivesse sido cobrado | A cobrança volta a "Previsto", e o contrato aparece de novo |
| Z3 | Fatura renegociada continua "Paga" depois do estorno | Renegocie a cobrança de uma fatura com nota, receba a nova conta e estorne: a fatura fica "Paga", e a medição da obra, "Recebida" | As duas voltam ao que eram, também quando a conta foi renegociada mais de uma vez |

## Como ficou

- O caminho de volta mora num lugar só (`lib/financeiro/reabertura-server.ts`) e é o avesso da baixa: conta, parcela,
  fatura, medição da obra e as cobranças renegociadas.
- A cobrança volta a "Previsto" só quando ainda não tem nota. Com nota ou boleto, volta a "A receber", como antes.

## SQL opcional, para o que já ficou preso

`prisma/sql/2027-07-14_estorno_reabertura_preencher.sql`, depois de publicar. O sistema funciona sem ele.

- Solta as faturas paradas em "Aprovada" sem nota e as mensalidades com recebimento estornado.
- Não muda valor nem data. Não toca no que tem boleto, nota ou dinheiro recebido.
- A fatura que ficou "Paga" depois do estorno de uma renegociação (Z3) não entra: confira esses casos à mão.

## Conferido, e volta igual

- Contas a receber: cancelar e reabrir, renegociar e desfazer, perda e reverter, baixa em lote e Voltar para em aberto.
- Contas a pagar: baixa com juros, multa, desconto ou outra conta e estorno; cancelar e reabrir; agendar.
- Conciliação: conciliar exato, com juros, tarifa, desconto ou em parte e desfazer; lançar pela linha e excluir; arquivar.
- Contrato: suspender, encerrar ou cancelar e reativar; reajuste e desfazer; faturar o mês e cancelar as faturas.
- Estoque e compras: entrada e saída à mão e excluir (o custo médio volta); receber e devolver.
- Também: transferência, nota registrada, orçamento faturado, pedido do cliente e folha fechada.

## Fica como está

- A forma de pagamento da conta a receber continua a da baixa estornada (era Boleto, fica PIX). Para voltar seria
  preciso guardar a anterior, numa coluna nova. Contas a pagar já não troca a forma.
- Na conciliação, "Só desfazer" mantém o recebimento na conta do extrato, para onde a pessoa o trouxe.
- Orçamento reativado volta a rascunho e guarda quem aprovou da outra vez: é a prova do aceite antigo.
