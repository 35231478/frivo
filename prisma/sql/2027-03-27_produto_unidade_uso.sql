-- PRODUTO — UNIDADE DE USO (ESTOQUE-CONTAGEM, parte 2).
--
--   "produtos": duas colunas novas, opcionais e vazias em toda linha existente:
--     "unidade_uso" (TEXT)          a unidade em que o produto é usado no kit, na composição, no orçamento e na OS (ex.: m);
--     "fator_uso"   (DECIMAL 14,6)  quanto vale 1 unidade de uso na unidade de estoque (ex.: 1 m = 0,123 kg).
--   Vazias = o produto continua como sempre (digita, guarda e baixa na unidade de estoque).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, sem padrão e sem NOT NULL. Nenhuma
-- linha existente é alterada; nenhuma tabela nova; nenhum enum; nenhum perfil. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-27_produto_unidade_uso.sql

BEGIN;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "unidade_uso" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "fator_uso" DECIMAL(14,6);

COMMIT;
