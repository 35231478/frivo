-- Centro de custo: código livre da empresa (prova das funções do Conta Azul, linha 90)
-- Aditivo e idempotente: só a coluna centros_custo.codigo, vazia. Nenhum dado existente muda.
-- Rodar ANTES do merge, no banco de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-03_centro_custo_codigo.sql
BEGIN;

ALTER TABLE "centros_custo" ADD COLUMN IF NOT EXISTS "codigo" VARCHAR(20);

COMMIT;
