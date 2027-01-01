-- CONTRATO e PROPOSTA: a frequência das visitas separada da frequência da cobrança (cobrar por mês, visitar a cada 3 meses).
--
--   "contratos"."intervalo_visitas"    de quantos em quantos meses o plano de manutenção do contrato prevê a visita.
--   "orcamentos"."intervalo_visitas"   o mesmo, na venda recorrente que ainda não virou contrato.
--   Vazio = a visita segue a cobrança, como sempre foi.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, colunas opcionais e sem valor padrão.
-- Nenhum INSERT, UPDATE ou DELETE: os contratos, orçamentos e planos que já existem ficam iguais.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-29_frequencia_das_visitas.sql

BEGIN;

ALTER TABLE "contratos"
    ADD COLUMN IF NOT EXISTS "intervalo_visitas" INTEGER;

ALTER TABLE "orcamentos"
    ADD COLUMN IF NOT EXISTS "intervalo_visitas" INTEGER;

COMMIT;
