-- PAGAMENTO NA PÁGINA DO ORÇAMENTO APROVADO: o liga e desliga do quadro, em Configurações › Orçamentos e propostas.
--
--   "configuracoes"."orcamento_pagamento_no_link"  true = o orçamento aprovado mostra ao cliente a cobrança em aberto
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE.
-- Ligado de fábrica, como pedido. Nenhum boleto, Pix ou aviso sai por causa desta coluna.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-30_pagamento_no_orcamento.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "orcamento_pagamento_no_link" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
