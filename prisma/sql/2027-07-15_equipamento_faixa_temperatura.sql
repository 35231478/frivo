-- CÂMARA FRIA: a faixa de temperatura no cadastro do equipamento.
--
--   "equipamentos"."temperatura_min"   a menor temperatura esperada dentro da câmara, em °C. Vazio = sem limite.
--   "equipamentos"."temperatura_max"   a maior, em °C. Vazio = sem limite.
--
-- A medição do técnico fora da faixa só avisa (no app e no escritório): nunca impede a conclusão da OS.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, colunas opcionais e sem valor padrão.
-- Nenhum INSERT, UPDATE ou DELETE: os equipamentos que já existem ficam com as colunas vazias e tudo segue como hoje.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-15_equipamento_faixa_temperatura.sql

BEGIN;

ALTER TABLE "equipamentos"
    ADD COLUMN IF NOT EXISTS "temperatura_min" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "temperatura_max" DOUBLE PRECISION;

COMMIT;
