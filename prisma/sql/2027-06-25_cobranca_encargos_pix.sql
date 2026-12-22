-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- COBRANÇA C1 (21/12) — Configurar cobranças: a multa e os juros padrão do Pix
--
--   "configuracoes"."pix_multa_percentual": multa por atraso de quem paga por Pix, em % do valor (padrão de fábrica 2).
--   "configuracoes"."pix_juros_mes_percentual": juros ao mês de quem paga por Pix, em % (padrão de fábrica 1).
--
-- O boleto continua com as colunas que já existem ("boleto_multa_percentual" e "boleto_juros_mes_percentual", de
-- 2027-05-10): a tela nova grava nelas, e a emissão do boleto só as lê, como hoje.
--
-- NOT NULL com DEFAULT 2 e 1: as empresas que já existem ficam com 2% e 1% ao mês no Pix, o mesmo padrão do
-- boleto. Nenhuma conta, recebimento ou boleto é alterado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): DUAS colunas novas.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-25_cobranca_encargos_pix.sql
--
-- Para desfazer:
--   ALTER TABLE "configuracoes" DROP COLUMN "pix_multa_percentual", DROP COLUMN "pix_juros_mes_percentual";
BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pix_multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 2;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pix_juros_mes_percentual" DECIMAL(5,2) NOT NULL DEFAULT 1;

COMMIT;
