-- ESTOQUE, ES-03 (varredura 16/12): a entrada lançada à mão ("Chegou material", Estoque › Lançar) ganha origem própria.
--
--   ENUM "OrigemMovimentacaoEstoque": valor NOVO 'ENTRADA_MANUAL', no fim. Na tela: "Entrada manual" (extrato e filtro
--   de origem). Só os lançamentos NOVOS usam o valor; as entradas manuais antigas continuam gravadas como 'COMPRA'
--   (nenhuma linha do razão muda).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS. Nenhuma tabela muda, nenhum UPDATE,
-- nenhum dado. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-11_estoque_origem_entrada_manual.sql

BEGIN;

-- PostgreSQL 12+: acrescentar valor de enum dentro da transação é permitido (o valor só não é usado aqui)
ALTER TYPE "OrigemMovimentacaoEstoque" ADD VALUE IF NOT EXISTS 'ENTRADA_MANUAL';

COMMIT;
