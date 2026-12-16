-- PREVISÃO DE RECEBIMENTO, PR 6 (docs/contas-receber/proposta.md, Parte 2 e resposta 2 do Edione): a data em que o
-- cliente disse que paga.
--
--   "contas_receber"."previsao_recebimento" (DATE, opcional)   só guardada e mostrada. Não mexe no vencimento, no status
--                                                              nem nos juros do boleto. Entra no Editar, na gaveta, no
--                                                              filtro e no "Colunas" da lista.
--
-- As contas que já existem ficam com a previsão vazia.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nenhuma
-- conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-23_previsao_recebimento.sql

BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "previsao_recebimento" DATE;

COMMIT;
