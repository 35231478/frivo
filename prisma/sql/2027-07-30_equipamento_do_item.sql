-- ORÇAMENTO e OS: o equipamento de cada linha (serviço e produto), para o documento, a OS gerada e o histórico do equipamento.
--
--   "orcamento_servicos"."equipamento_ids"    os equipamentos do cliente em que o serviço é feito.
--   "orcamento_produtos"."equipamento_ids"    os equipamentos que recebem o produto ou a peça.
--   "os_itens_orcamento"."equipamento_ids"    o mesmo, copiado para a OS gerada do orçamento.
--   Vazio = linha sem equipamento, como sempre foi.
--
-- Guarda só os ids, sem chave estrangeira: equipamento excluído do cadastro não apaga nem trava a linha.
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, com lista vazia de padrão (não regrava a tabela).
-- Nenhum INSERT, UPDATE ou DELETE: os orçamentos e as OS que já existem ficam iguais.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-30_equipamento_do_item.sql

BEGIN;

ALTER TABLE "orcamento_servicos"
    ADD COLUMN IF NOT EXISTS "equipamento_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "orcamento_produtos"
    ADD COLUMN IF NOT EXISTS "equipamento_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "os_itens_orcamento"
    ADD COLUMN IF NOT EXISTS "equipamento_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

COMMIT;
