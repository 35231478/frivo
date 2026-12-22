-- COBRANÇA C7 (pagar a fatura do cartão de crédito a partir da conta corrente). O "Pagar fatura" da aba Faturas do
-- cartão grava uma transferência da conta de pagamento para o cartão, ligada à fatura escolhida. Entra:
--
--   "transferencias_contas"."fatura_mes"   (VARCHAR(7), sem padrão, aceita vazio)   o mês da fatura paga ("AAAA-MM",
--                                                                                   o mês do vencimento). Só preenchida
--                                                                                   pelo "Pagar fatura".
--
-- As transferências que já existem ficam com a coluna VAZIA: para elas, a fatura continua saindo da data (a que fechou
-- por último até o dia do pagamento), como no C6. Nenhum dado é copiado nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE,
-- nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_fatura_cartao_pagamento.sql

BEGIN;

ALTER TABLE "transferencias_contas" ADD COLUMN IF NOT EXISTS "fatura_mes" VARCHAR(7);

COMMIT;
