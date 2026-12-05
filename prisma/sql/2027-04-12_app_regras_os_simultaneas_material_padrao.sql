-- LEVA CAMPO 05/12 — T4 REGRAS do app do técnico.
--
--   Item 18 (OS simultâneas): "configuracoes" (tabela existente) ganha uma coluna NOVA, com padrão:
--     - "app_os_simultaneas": quantas OS o técnico pode ter em andamento ao mesmo tempo. Texto validado no código
--       (lib/tecnico/simultaneas): 'UMA' (uma por vez), 'MESMO_LOCAL' (mais de uma só no mesmo local de atendimento)
--       ou 'LIVRE' (sem restrição). As empresas que já existem ficam com 'MESMO_LOCAL' (o padrão pedido).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_app_regras_os_simultaneas_material_padrao.sql

BEGIN;

-- Item 18: OS simultâneas, por empresa
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_os_simultaneas" TEXT NOT NULL DEFAULT 'MESMO_LOCAL';

COMMIT;
