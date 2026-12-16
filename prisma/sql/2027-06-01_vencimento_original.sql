-- VENCIMENTO ORIGINAL (docs/financeiro/paridade-passagem.md, decisão 1 do Edione de 12/12; igual ao Conta Azul): o
-- vencimento de antes da PRIMEIRA troca de vencimento, no receber e no pagar.
--
--   "contas_receber"."vencimento_original" (DATE, opcional)   gravado pelo sistema na primeira troca de vencimento
--   "contas_pagar"."vencimento_original"   (DATE, opcional)   (Editar, lápis, lote, boleto). Vazio = nunca mudou: o
--                                                             original é o próprio vencimento. Usado no filtro
--                                                             "Vencimento original" do Extrato.
--
-- As contas que já existem ficam com o campo vazio (para elas, o original é o vencimento de hoje).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nenhuma
-- conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-01_vencimento_original.sql

BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "vencimento_original" DATE;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "vencimento_original" DATE;

COMMIT;
