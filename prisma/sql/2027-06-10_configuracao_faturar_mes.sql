-- FATURAR O MÊS (PR4): dia de corte configurável e "Faturar o mês sozinho" (desligado por padrão).
--
-- O que entra (ADITIVO; nada é removido nem alterado), em "configuracoes":
--   "faturar_mes_corte" (int, padrão 10): até este dia o "Faturar o mês" abre no mês anterior (o comportamento de hoje).
--   "faturar_mes_auto" (boolean, padrão false): ligado, a rotina diária gera as faturas do mês sozinha.
--   "faturar_mes_dia" (int, padrão 5): o dia do mês em que a rotina gera.
--   "faturar_mes_auto_por_id" (text, nulo): quem ligou; as faturas automáticas saem em nome dessa pessoa.
--   "faturar_mes_ultima" (text, nulo): a competência ("2026-11") da última geração automática (não gera duas vezes).
--   "faturar_mes_ultima_em" (timestamp, nulo) e "faturar_mes_ultimo_resumo" (jsonb, nulo): quando e o que gerou (o aviso no sino).
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS. Pode rodar mais de uma vez. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-10_configuracao_faturar_mes.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_corte" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_auto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_dia" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_auto_por_id" TEXT;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_ultima" TEXT;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_ultima_em" TIMESTAMP(3);
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_mes_ultimo_resumo" JSONB;

COMMIT;
