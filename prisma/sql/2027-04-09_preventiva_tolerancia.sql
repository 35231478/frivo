-- PORTAL – RODADA 3 (PR 3): tolerância da preventiva do PMOC, por empresa.
--
--   "configuracoes" (tabela existente) ganha uma coluna NOVA, com padrão:
--     - "preventiva_tolerancia_dias": quantos dias depois do fim do mês de competência a preventiva ainda conta
--       como em dia no portal e no relatório mensal do contrato. 0 = só dentro do mês (o padrão pedido).
--     As linhas que já existem ficam com 0.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-09_preventiva_tolerancia.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "preventiva_tolerancia_dias" INTEGER NOT NULL DEFAULT 0;

COMMIT;
