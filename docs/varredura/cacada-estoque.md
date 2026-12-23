# Caçada de defeitos: Estoque, giro, movimentações e custo de compra (18ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: Situação de estoque, Giro de estoque, Curva ABC, Movimentações, extrato do produto, movimentação manual, inventário, venda sem OS, compra sem nota (alterar, cancelar, devolver), última compra e custo médio, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| S1 | Alterar uma compra ou devolver ao fornecedor contava como consumo: o produto nunca usado aparecia na classe A, com giro e cobertura inventados, e as entradas saíam em dobro | Comprar 10 sem nota › Editar a compra › Relatórios › Giro de estoque | O que voltou ao fornecedor sai das entradas; consumo, só o que foi usado |
| S2 | A tabela do Giro não fechava: o ajuste de inventário não aparecia em coluna nenhuma, nem na planilha | Produto com ajuste no período | Coluna Ajustes: saldo inicial + entradas − consumo + ajustes = saldo final |
| S3 | A venda de produto sem OS aparecia como "Ordem de serviço" nas Movimentações (no extrato do produto já era "Venda"), e não dava para filtrar | Faturar um produto avulso › Movimentações de estoque | Origem Venda, na lista, no filtro e no arquivo |
| S4 | Nas Movimentações, clicar num cartão zerava os outros quatro | Clicar em Entrada | Os cartões continuam contando cada tipo do período |
| S5 | "Última compra" do pedido mostrava o preço de uma compra cancelada ou alterada, e a compra sem nota vinha sem fornecedor. O mesmo preço entrava no último custo, usado em comissões, na planilha de produtos e no orçado x realizado | Comprar por R$ 20 › comprar por R$ 200 por engano › cancelar › novo pedido do produto | R$ 20,00 e o fornecedor |
| S6 | Devolver uma compra que não entrou no estoque (lançada com o módulo Estoque desligado) tirava do estoque: saldo negativo | Compra com o módulo desligado › ligar › Devolver | Abate a conta a pagar e não mexe no saldo |
| S7 | O aviso "o custo mudou" da nota de compra ignorava as entradas antigas lançadas à mão | Produto com entrada manual antiga › abrir uma nota dele | Compara com todas as entradas |
| S8 | A margem que fecha (Frivo IA) usava um custo médio próprio, sem o ajuste de custo nem a devolução ao fornecedor | Ajustar o custo médio de um produto › orçamento com ele | O mesmo custo médio do Estoque |

Testes: `tests/unit/cacada-estoque-pg.test.ts` (PostgreSQL real) e `tests/unit/compras-estoque-relatorios.test.ts`.

## O que confere depois de publicar

- O consumo, o giro e a classe mudam nos produtos com compra alterada ou devolvida no período.
- Comissão já gravada não é recalculada.

## Lido e sem defeito

O saldo por local e por veículo, a contagem com desconto dos veículos, a movimentação com data passada, o reajuste de preço em lote e o desfazer, a baixa da venda sem OS e a volta dela ao cancelar a fatura.
