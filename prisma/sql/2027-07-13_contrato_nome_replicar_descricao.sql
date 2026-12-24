-- CONTRATO (como no Field): o nome do contrato e a chave "Replicar descrição nas ordens de serviço".
--
--   "contratos" (colunas novas)
--      "nome"                   o apelido do contrato, até 50 letras; vazio nos que já existem
--      "replicar_descricao_os"  a OS que o plano do contrato gera leva a descrição do contrato; desligado por padrão
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum contrato e nenhuma OS mudam. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-13_contrato_nome_replicar_descricao.sql

BEGIN;

ALTER TABLE "contratos"
    ADD COLUMN IF NOT EXISTS "nome" TEXT,
    ADD COLUMN IF NOT EXISTS "replicar_descricao_os" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
