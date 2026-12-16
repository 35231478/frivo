-- PREVISÃO DE PAGAMENTO, P6 (docs/contas-pagar/proposta.md, Parte 2 e mapa do banco): a data em que a empresa
-- pretende pagar a despesa.
--
--   "contas_pagar"."previsao_pagamento" (DATE, opcional)   só guardada e mostrada. Não mexe no vencimento, no status
--                                                          nem nos cards. Entra no Editar, no filtro, no "Colunas" e na
--                                                          coluna Pagamento da lista (vazia = a lista mostra o vencimento).
--
-- As contas que já existem ficam com a previsão vazia.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nenhuma
-- conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-24_previsao_pagamento.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "previsao_pagamento" DATE;

COMMIT;
