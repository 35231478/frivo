-- SEGUNDA RODADA DO APP, item 12 (A30+A31): a UNIDADE EXTERNA depois do cadastro.
--
--   "equipamentos" (tabela existente) ganha colunas NOVAS:
--     - "externa_capacidade", "externa_fluido", "externa_tensao" (TEXT, anuláveis, sem padrão): a capacidade, o fluido
--       e a tensão da unidade externa do split 1 para 1 (lidos da etiqueta da condensadora ou digitados);
--     - "externa_fotos" (TEXT[], padrão lista vazia): até 5 fotos da unidade externa (o aparelho e onde ele fica). No
--       split 1 para 1 ficam na interna; na condensadora cadastrada (multi-split/VRF), nela mesma.
--   "configuracoes" (tabela existente) ganha "app_locais_externa" (JSONB, anulável, sem padrão): as opções rápidas do
--     Local da unidade externa no app, por empresa. Vazia = o padrão de fábrica do código.
--
--   As linhas que já existem: as colunas de texto e a da configuração ficam NULL; "externa_fotos" fica com a lista
--   vazia pelo padrão (PostgreSQL 11+ não reescreve a tabela para isso). Nada do que já está gravado muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-26_app_unidade_externa.sql

BEGIN;

ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_capacidade" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_fluido" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_tensao" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_fotos" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_locais_externa" JSONB;

COMMIT;
