-- ORÇAMENTOS IGUAL AO FIELD, PARTE 18d (docs/os-field/cliques-orcamentos.md): APROVADO GERA OS E COBRANÇA.
--
--   "configuracoes"."aprovacao_gera_os"        true = o orçamento aprovado gera sozinho a OS
--   "configuracoes"."aprovacao_gera_cobranca"  true = o orçamento aprovado gera sozinho a cobrança (conta a receber)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE.
-- Ligadas de fábrica, como pedido. Quem fatura pela OS ou em partes desliga a cobrança em Configurações.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-30_aprovacao_gera_os_cobranca.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "aprovacao_gera_os" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "aprovacao_gera_cobranca" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
