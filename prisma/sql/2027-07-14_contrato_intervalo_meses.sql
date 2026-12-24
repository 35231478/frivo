-- CONTRATO (como no Conta Azul): "Repetir a cada" aceita qualquer número de meses ou anos.
--
--   "contratos"."intervalo_meses"      os meses entre uma cobrança e a outra quando não é mensal, bimestral, trimestral,
--                                      semestral nem anual (a cada 4 meses, a cada 2 anos). Vazio = vale a periodicidade.
--   "orcamentos"."intervalo_contrato"  o mesmo, na venda recorrente que ainda não virou contrato.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, colunas opcionais e sem valor padrão.
-- Nenhum INSERT, UPDATE ou DELETE: os contratos e orçamentos que já existem ficam com a coluna vazia e cobram como hoje.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-14_contrato_intervalo_meses.sql

BEGIN;

ALTER TABLE "contratos"
    ADD COLUMN IF NOT EXISTS "intervalo_meses" INTEGER;

ALTER TABLE "orcamentos"
    ADD COLUMN IF NOT EXISTS "intervalo_contrato" INTEGER;

COMMIT;
