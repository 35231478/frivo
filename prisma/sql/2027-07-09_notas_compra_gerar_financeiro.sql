-- NOTAS DE COMPRA (padrão Conta Azul, linha 664): ao gerar a compra pela nota, a pessoa escolhe se ela gera as contas a pagar.
--
--   "notas_compra" (coluna nova)
--      "gerar_financeiro"   se lançar a nota cria as contas a pagar (padrão: cria, como hoje)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum INSERT, UPDATE ou DELETE: as notas existentes ficam com o
-- padrão, que é o comportamento de hoje. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-09_notas_compra_gerar_financeiro.sql

BEGIN;

ALTER TABLE "notas_compra"
    ADD COLUMN IF NOT EXISTS "gerar_financeiro" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
