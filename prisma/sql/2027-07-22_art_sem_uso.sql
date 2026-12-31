-- ART QUE NÃO COBRE MAIS NENHUM PLANO VIGENTE (decisão do Edione, 30/12/2026): o Frivo avisa e não encerra sozinho.
--
--   "arts"."manter_sem_uso_em"        quando a pessoa escolheu Manter a ART sem uso: o aviso não volta para ela.
--   "art_itens"."manter_sem_uso_em"   o mesmo, por item da ART múltipla.
--
-- As duas nascem vazias: nenhuma ART é encerrada nem marcada por este arquivo.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-22_art_sem_uso.sql

BEGIN;

ALTER TABLE "arts" ADD COLUMN IF NOT EXISTS "manter_sem_uso_em" TIMESTAMP(3);
ALTER TABLE "art_itens" ADD COLUMN IF NOT EXISTS "manter_sem_uso_em" TIMESTAMP(3);

COMMIT;
