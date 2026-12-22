-- CONCILIAÇÃO BANCÁRIA, PR4 (saldo do dia: banco x Frivo). O extrato OFX traz o saldo da conta no banco
-- (<LEDGERBAL>: BALAMT no dia DTASOF). A importação passa a guardar esse saldo, que é a âncora para comparar, dia a
-- dia, o saldo do banco com o saldo da conta no Frivo. Entram:
--
--   "extrato_importacoes"."saldo_banco"     (DECIMAL(14,2), pode ser nulo)  o saldo que o banco informa no arquivo.
--   "extrato_importacoes"."saldo_banco_em"  (DATE, pode ser nulo)           o dia desse saldo (fim do dia).
--
-- As importações que já existem ficam com as duas colunas vazias (o arquivo não é guardado; não há de onde tirar o
-- saldo). O saldo aparece a partir da próxima importação de cada conta. Nenhum dado é copiado nem recalculado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE,
-- nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_conciliacao_saldo_banco.sql

BEGIN;

ALTER TABLE "extrato_importacoes" ADD COLUMN IF NOT EXISTS "saldo_banco" DECIMAL(14,2);
ALTER TABLE "extrato_importacoes" ADD COLUMN IF NOT EXISTS "saldo_banco_em" DATE;

COMMIT;
