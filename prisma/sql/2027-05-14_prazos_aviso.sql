-- Prazos de aviso (varredura operacional, GER-05, proposta 5.4 aprovada): os números que eram fixos no código viram
-- configuração da empresa, com o padrão de fábrica de hoje (30 dias cada).
--
--   "configuracoes"."garantia_equipamento_aviso_dias": a garantia do equipamento aparece como "vencendo" quando o fim
--     está nos próximos N dias (selo, lista e filtro de equipamentos, painel inicial).
--   "configuracoes"."fora_da_faixa_dias": o painel inicial conta as medições fora da faixa dos últimos N dias.
--   "configuracoes"."garantia_obra_aviso_dias": a obra entregue mostra "Garantia a vencer" quando o fim da garantia
--     está nos próximos N dias (alertas da obra e ficha do cliente).
--
-- NOT NULL com DEFAULT 30: as empresas já cadastradas e as novas ficam com 30 dias, exatamente o de hoje. Nada muda na
-- tela de quem não mexer na configuração.
--
-- É só configuração de aviso: nenhum equipamento, medição, obra ou garantia é criado, alterado ou apagado.
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): TRÊS colunas novas.
--
-- Prévia (antes de rodar; só leitura): as empresas que vão receber o padrão.
--   SELECT empresa_id FROM configuracoes ORDER BY empresa_id;
--
-- Conferência (depois de rodar; só leitura):
--   SELECT empresa_id, garantia_equipamento_aviso_dias, fora_da_faixa_dias, garantia_obra_aviso_dias
--     FROM configuracoes ORDER BY empresa_id;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-14_prazos_aviso.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "garantia_equipamento_aviso_dias" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "fora_da_faixa_dias" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "garantia_obra_aviso_dias" INTEGER NOT NULL DEFAULT 30;

COMMIT;
