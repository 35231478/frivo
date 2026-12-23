-- NOTAS FISCAIS DE SERVIÇO: o número e a série do RPS (o recibo provisório que virou a nota), como no Conta Azul.
--
--   colunas novas em "notas_fiscais":
--     "rps_numero" (TEXT, nulo)   o número do RPS, informado pelo PlugNotas na consulta da nota
--     "rps_serie"  (TEXT, nulo)   a série do RPS
--
-- Nascem vazias nas notas que já existem: nenhum valor é copiado, alterado ou apagado. A nota de antes ganha o número se
-- for consultada de novo.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, UPDATE ou DELETE.
--
-- Rodar ANTES do merge: o código novo lê as duas colunas.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-06_nfse_rps.sql
--
-- Para desfazer: ALTER TABLE "notas_fiscais" DROP COLUMN "rps_numero", DROP COLUMN "rps_serie";

BEGIN;

ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "rps_numero" TEXT;
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "rps_serie" TEXT;

COMMIT;
