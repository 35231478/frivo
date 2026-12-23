-- CÓDIGO DO CENTRO DE CUSTO (como no Conta Azul, auditoria de 23/12, lote 3).
--
-- O que entra: "centros_custo"."codigo", opcional, até 20 caracteres. ADITIVO: uma coluna nova, nula; nenhum UPDATE. Os
-- centros de hoje continuam sem código, e nada muda nos lançamentos.
--
-- IDEMPOTENTE. Roda ANTES do merge:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-07_centro_custo_codigo.sql

BEGIN;

ALTER TABLE "centros_custo" ADD COLUMN IF NOT EXISTS "codigo" VARCHAR(20);

COMMIT;
