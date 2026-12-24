-- ASSUMIR VISITA: a permissão do app do colaborador (Configurações > App do colaborador).
--
--   "configuracoes"."app_assumir_visita"   o técnico pode assumir, pelo app, a visita de um colega da mesma equipe.
--                                          Toda empresa começa DESLIGADA; cada uma liga na tela.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-16_app_assumir_visita.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_assumir_visita" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
