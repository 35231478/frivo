-- Pedido de compra recorrente: o dia do mês da regra (a do dia 31 cai em 28/02 e volta ao 31 em março).
-- Aditivo e idempotente. Vazio nas regras que já existem: vale o dia da próxima data, e a rotina preenche ao gerar.
ALTER TABLE "pedidos_compra_recorrencia" ADD COLUMN IF NOT EXISTS "dia_base" INTEGER;
