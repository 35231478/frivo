-- CONTRATOS, DESFAZER O REAJUSTE APLICADO (varredura 16/12, CO-06). Decisão do Edione: "Desfazer" enquanto nenhuma
-- fatura saiu com o valor reajustado.
--
--   "reajustes_contrato"."desfeito_em"        quando o reajuste aplicado foi desfeito (o valor do contrato voltou)
--   "reajustes_contrato"."desfeito_por_nome"  quem desfez (o nome, como ficou no histórico do contrato)
--   "reajustes_contrato"."ano_desfeito"       o aniversário do reajuste desfeito. Ao desfazer, o "ano_referencia"
--                                             fica vazio para o aniversário voltar a "Reajustes a aplicar" (o índice
--                                             único contrato × ano continua valendo para as decisões em vigor)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): três colunas novas, vazias. Nenhuma linha existente muda.
-- Não usa `prisma migrate`.
--
-- Conferência (depois de rodar; só leitura):
--   SELECT count(*) AS reajustes, count("desfeito_em") AS desfeitos FROM "reajustes_contrato";
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-12_reajuste_desfazer.sql

BEGIN;

ALTER TABLE "reajustes_contrato" ADD COLUMN IF NOT EXISTS "desfeito_em" TIMESTAMP(3);
ALTER TABLE "reajustes_contrato" ADD COLUMN IF NOT EXISTS "desfeito_por_nome" TEXT;
ALTER TABLE "reajustes_contrato" ADD COLUMN IF NOT EXISTS "ano_desfeito" INTEGER;

COMMIT;
