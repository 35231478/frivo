-- DETALHE DO LANÇAMENTO, PR B (docs/financeiro/detalhe-do-lancamento.md): o "Informar recebimento" como o do Conta
-- Azul, com Juros, Multa, Desconto e Tarifa separados. O recebimento já tinha "juros_multa" (juros e multa juntos) e
-- "desconto". Faltavam:
--
--   "conta_receber_recebimentos"."multa"   (DECIMAL(12,2), NOT NULL, padrão 0)  a parte de "juros_multa" que é multa.
--                                                                                "juros_multa" continua sendo a soma
--                                                                                (juros = juros_multa - multa).
--   "conta_receber_recebimentos"."tarifa"  (DECIMAL(12,2), NOT NULL, padrão 0)  a tarifa que o banco descontou: entra
--                                                                                a menos no caixa; a conta quita igual.
--
-- Os recebimentos que já existem ficam com 0 nas duas colunas (o que tinham de juros e multa continua em
-- "juros_multa", contado como juros). Nenhum dado é copiado nem recalculado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE,
-- nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-27_recebimento_multa_tarifa.sql

BEGIN;

ALTER TABLE "conta_receber_recebimentos" ADD COLUMN IF NOT EXISTS "multa" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "conta_receber_recebimentos" ADD COLUMN IF NOT EXISTS "tarifa" DECIMAL(12,2) NOT NULL DEFAULT 0;

COMMIT;
