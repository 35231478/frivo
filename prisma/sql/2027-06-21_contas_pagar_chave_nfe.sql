-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FRIVO IA, FASE 2 (20/12) — a chave da NF-e na conta a pagar (contas_pagar.chave_nfe)
--
-- Para o "lançar a partir de documento": a conta lançada pela leitura do XML (ou da foto/PDF) da NF-e guarda
-- a chave de 44 dígitos, e o aviso de duplicidade antes de salvar procura a mesma chave na empresa.
--
-- Aditivo e idempotente: uma coluna nova, vazia e opcional, e um índice. Nenhum UPDATE, nenhum DELETE;
-- as contas que já existem ficam com a coluna vazia. Rodar de novo não muda nada.
-- Sem UNIQUE de propósito: uma NF-e com duplicatas vira várias contas (uma por parcela) com a mesma chave,
-- e a duplicidade é um AVISO para a pessoa conferir, não um bloqueio.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-21_contas_pagar_chave_nfe.sql
--
-- Para desfazer: DROP INDEX "contas_pagar_empresa_id_chave_nfe_idx"; ALTER TABLE "contas_pagar" DROP COLUMN "chave_nfe";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "chave_nfe" VARCHAR(44);

CREATE INDEX IF NOT EXISTS "contas_pagar_empresa_id_chave_nfe_idx" ON "contas_pagar" ("empresa_id", "chave_nfe");

COMMIT;

-- Conferir:
-- SELECT column_name, data_type, character_maximum_length, is_nullable FROM information_schema.columns
--  WHERE table_name = 'contas_pagar' AND column_name = 'chave_nfe';
