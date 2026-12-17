-- PORTAL DO CLIENTE, ACESSOS POR LOCAL (PR 1: o escopo). Proposta aprovada no #607 (Parte 2 e Parte 3) e a decisão
-- do Edione sobre o achado PC2-17 da varredura de 17/12 (docs/varredura/portal-cliente-17-12.md).
--
--   "contatos_cliente"."papel_portal"   "ADMINISTRADOR" (todos os locais do cliente) ou "LOCAL" (Usuário de local: só os
--                                       locais da tabela abaixo). VAZIO = como sempre foi: o contato vê todos os locais
--                                       do cliente, com as permissões que já tem. Todos os contatos de hoje ficam vazios.
--   "contato_cliente_locais"            os locais de cada Usuário de local (um deles marcado como padrão)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e as
-- FKs guardadas por conname. Nenhum INSERT, nenhum UPDATE: nenhum contato muda de papel, ninguém perde nem ganha acesso.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-11_portal_acessos_por_local.sql

BEGIN;

ALTER TABLE "contatos_cliente" ADD COLUMN IF NOT EXISTS "papel_portal" TEXT;

CREATE TABLE IF NOT EXISTS "contato_cliente_locais" (
  "id"         TEXT         NOT NULL,
  "empresa_id" TEXT         NOT NULL,
  "contato_id" TEXT         NOT NULL,
  "unidade_id" TEXT         NOT NULL,
  "padrao"     BOOLEAN      NOT NULL DEFAULT false,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contato_cliente_locais_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "contato_cliente_locais_empresa_id_idx" ON "contato_cliente_locais" ("empresa_id");
CREATE INDEX IF NOT EXISTS "contato_cliente_locais_unidade_id_idx" ON "contato_cliente_locais" ("unidade_id");
CREATE UNIQUE INDEX IF NOT EXISTS "contato_cliente_locais_contato_id_unidade_id_key" ON "contato_cliente_locais" ("contato_id", "unidade_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contato_cliente_locais_contato_id_fkey' AND conrelid = '"contato_cliente_locais"'::regclass) THEN
    ALTER TABLE "contato_cliente_locais" ADD CONSTRAINT "contato_cliente_locais_contato_id_fkey"
      FOREIGN KEY ("contato_id") REFERENCES "contatos_cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contato_cliente_locais_unidade_id_fkey' AND conrelid = '"contato_cliente_locais"'::regclass) THEN
    ALTER TABLE "contato_cliente_locais" ADD CONSTRAINT "contato_cliente_locais_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura): todos os contatos de hoje seguem sem papel, e ninguém tem local ainda
-- SELECT count("papel_portal") AS com_papel, (SELECT count(*) FROM "contato_cliente_locais") AS locais FROM "contatos_cliente";
