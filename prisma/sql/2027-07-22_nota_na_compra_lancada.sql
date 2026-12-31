-- Compras: vincular a nota numa compra já lançada sem nota (30/12, linha 641 das diferenças do Conta Azul).
--
--   "notas_compra"."lancada_pela_compra": a mercadoria e as contas a pagar são as que a compra já lançou, e a nota só
--   documenta. Verdadeiro = a nota não deu entrada no estoque nem gerou conta. Falso em todas as notas de hoje.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma coluna com valor padrão falso,
-- sem UPDATE. Nenhuma linha existente muda.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-22_nota_na_compra_lancada.sql

BEGIN;

ALTER TABLE "notas_compra" ADD COLUMN IF NOT EXISTS "lancada_pela_compra" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
