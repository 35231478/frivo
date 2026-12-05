-- LEVA CAMPO 05/12 — T4 REGRAS do app do técnico.
--
--   Item 18 (OS simultâneas): "configuracoes" (tabela existente) ganha uma coluna NOVA, com padrão:
--     - "app_os_simultaneas": quantas OS o técnico pode ter em andamento ao mesmo tempo. Texto validado no código
--       (lib/tecnico/simultaneas): 'UMA' (uma por vez), 'MESMO_LOCAL' (mais de uma só no mesmo local de atendimento)
--       ou 'LIVRE' (sem restrição). As empresas que já existem ficam com 'MESMO_LOCAL' (o padrão pedido).
--
--   Item 23 (precisa de orçamento): colunas NOVAS, com padrão:
--     - "atividades_os"."precisa_orcamento": o técnico marcou no app que a OS precisa de orçamento (false = não).
--     - "atividades_os"."precisa_orcamento_obs": a observação curta opcional dele (nula = sem observação).
--     - "tipos_os"."pedir_orcamento_ao_concluir": o tipo de OS que gera o pedido de orçamento ao concluir (ex.:
--       Vistoria). As atividades e os tipos que já existem ficam com false.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_app_regras_os_simultaneas_material_padrao.sql

BEGIN;

-- Item 18: OS simultâneas, por empresa
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_os_simultaneas" TEXT NOT NULL DEFAULT 'MESMO_LOCAL';

-- Item 23: precisa de orçamento (na atividade) e "Ao concluir, pedir orçamento" (no tipo de OS)
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento_obs" TEXT;
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "pedir_orcamento_ao_concluir" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
