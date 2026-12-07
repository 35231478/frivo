-- A25 (segunda rodada, item 7): PREVISTO x VINCULADO. Duas colunas NOVAS, as duas aditivas:
--
--   "ordens_servico"."quantidade_prevista"      INTEGER NULL: quantos equipamentos a OS deve atender. Nulo = não
--                                               informado (a OS não compara o previsto com os vinculados).
--   "configuracoes"."os_previsto_do_orcamento"  BOOLEAN NOT NULL DEFAULT true: ao gerar a OS do orçamento, a
--                                               quantidade prevista vem dele (os equipamentos cobertos; sem eles, a
--                                               soma das quantidades inteiras dos serviços).
--
-- As OS que já existem ficam com "quantidade_prevista" NULA: nenhuma OS antiga ganha aviso. O previsto passa a existir
-- só na OS gerada do orçamento daqui para a frente ou quando o escritório digita na OS. As empresas que já existem
-- recebem o PADRÃO DE FÁBRICA (ligado) pelo próprio DEFAULT da coluna, sem UPDATE; cada uma desliga em Configurações ›
-- Ordens de serviço.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum, nenhuma
-- chave nova. Não usa `prisma migrate`.
--
-- Conferência antes (só leitura; as duas colunas ainda não existem, então as duas linhas devem sair "false"):
--   SELECT
--     EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ordens_servico' AND column_name = 'quantidade_prevista') AS os_tem_coluna,
--     EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'configuracoes' AND column_name = 'os_previsto_do_orcamento') AS cfg_tem_coluna;
--
-- Conferência depois (só leitura; nenhuma OS com previsto, todas as empresas com o padrão ligado):
--   SELECT COUNT(*) FILTER (WHERE "quantidade_prevista" IS NOT NULL) AS os_com_previsto, COUNT(*) AS os_total FROM "ordens_servico";
--   SELECT "os_previsto_do_orcamento", COUNT(*) FROM "configuracoes" GROUP BY 1;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-27_quantidade_prevista_a25.sql

BEGIN;

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "quantidade_prevista" INTEGER;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "os_previsto_do_orcamento" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
