-- FATURAR O MÊS (PR1): opção do cliente "Uma fatura por contrato".
--
-- O que entra (ADITIVO; nada é removido nem alterado):
--   "clientes"."fatura_por_contrato" (boolean, padrão false). Ligado, o "Gerar faturas" do Faturar o mês
--   faz uma fatura por contrato do cliente, e as OS e orçamentos avulsos numa fatura à parte. Desligado
--   (o padrão, e todos os clientes de hoje): uma fatura só com tudo o que foi marcado.
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS. Pode rodar mais de uma vez. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-09_cliente_fatura_por_contrato.sql

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "fatura_por_contrato" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
