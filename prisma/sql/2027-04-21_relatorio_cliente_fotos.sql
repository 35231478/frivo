-- RELATÓRIO AO CLIENTE (revisão do REL-4453): as fotos do relatório da atividade.
--
--   Colunas NOVAS, todas anuláveis e vazias (nenhuma linha que já existe é reescrita):
--     - "tipos_os"."relatorio_fotos_por_equipamento" (INTEGER): o limite de fotos por equipamento no relatório deste
--       tipo de OS (Configurações › Impressão da OS). Vazio = todas as fotos (o padrão; os clientes pedem muitas fotos).
--     - "fotos_atendimento"."no_relatorio" (BOOLEAN): o escritório tirou a foto do relatório (false). Vazio = entra.
--     - "servicos_adicionais_fotos"."no_relatorio" (BOOLEAN): o mesmo, para a foto do serviço adicional.
--     - "os_anexos"."no_relatorio" (BOOLEAN): a foto do serviço marcada para o relatório (true) ou tirada (false).
--       Vazio = a regra de fábrica: a foto de um equipamento entra; a foto geral da OS (sem equipamento: estacionamento,
--       fachada, veículo) só entra marcada (lib/relatorio-os/fotos › fotoNoRelatorio).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE, nenhum
-- enum, nenhum dado. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-21_relatorio_cliente_fotos.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "relatorio_fotos_por_equipamento" INTEGER;
ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "no_relatorio" BOOLEAN;
ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "no_relatorio" BOOLEAN;
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "no_relatorio" BOOLEAN;

COMMIT;
