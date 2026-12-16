-- NOVA RECEITA, PR 1 (docs/contas-receber/proposta.md, Parte 1): a tela de lançar uma receita no desenho do
-- Conta Azul ganha três campos da conta a receber.
--
--   "contas_receber"."data_competencia"  DATE         o dia a que a receita pertence
--   "contas_receber"."codigo_referencia" VARCHAR(60)  o número que o cliente usa (pedido de compra, contrato dele)
--   "contas_receber"."nsu"               VARCHAR(40)  o NSU da maquininha (só guardado e mostrado)
--   índice ("empresa_id", "data_competencia")         filtro e relatório por competência
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS.
-- As três colunas são opcionais e nascem vazias nas contas que já existem. Nenhum UPDATE, nenhum dado muda.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-16_nova_receita.sql

BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "data_competencia" DATE;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "nsu" VARCHAR(40);

CREATE INDEX IF NOT EXISTS "contas_receber_empresa_id_data_competencia_idx"
    ON "contas_receber" ("empresa_id", "data_competencia");

COMMIT;
