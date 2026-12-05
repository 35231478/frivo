-- DECISÕES 05/12, D12: o motivo do cancelamento da conta a pagar fica guardado.
--
--   "contas_pagar" (tabela existente) ganha uma coluna NOVA, sem padrão:
--     - "motivo_cancelamento": o motivo digitado ao cancelar a conta (na conta ou em lote). Aparece no detalhe
--       da conta. As contas que já existem (inclusive as já canceladas) ficam com a coluna vazia (NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-10_conta_pagar_motivo_cancelamento.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "motivo_cancelamento" TEXT;

COMMIT;
