-- CADASTRO ÚNICO COM PERFIS (Frente F, item 5; plano A aprovado pelo Edione): o cadastro do cliente ganha os perfis
-- Fornecedor e Transportadora e o tipo Estrangeira, como no Conta Azul. As tabelas "clientes" e "fornecedores"
-- continuam; o perfil Fornecedor de um cliente é o fornecedor LIGADO a ele (fornecedores.cliente_id).
--
--   enum "TipoPessoa": valor novo 'ESTRANGEIRA'
--   "clientes"."perfil_transportadora" (BOOLEAN, padrão false)   o perfil Transportadora
--   "clientes"."pais"                  (TEXT, nulo)              o país do cadastro estrangeiro
--   "fornecedores"."cliente_id"        (TEXT, nulo, único, FK)   o cliente do mesmo cadastro (apagar o cliente
--                                                                 só desliga: ON DELETE SET NULL)
--
-- Toda coluna nova é nula ou tem padrão que mantém o comportamento de hoje. Nenhum dado existente é copiado, alterado
-- ou apagado. Ligar os fornecedores que já existem aos clientes de mesmo CNPJ é OUTRO arquivo, que não roda sozinho:
-- prisma/sql/2027-06-30_cadastro_unico_ligar_fornecedores_NAO_RODAR.sql (com o SELECT do que mudaria).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- CREATE INDEX IF NOT EXISTS e a chave estrangeira protegida. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_cadastro_unico_perfis.sql

-- Fora da transação: o valor novo do enum fica valendo na hora
ALTER TYPE "TipoPessoa" ADD VALUE IF NOT EXISTS 'ESTRANGEIRA';

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "perfil_transportadora" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "pais" TEXT;

ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "cliente_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "fornecedores_cliente_id_key" ON "fornecedores"("cliente_id");

DO $$ BEGIN
  ALTER TABLE "fornecedores" ADD CONSTRAINT "fornecedores_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
