-- CADASTROS IGUAIS AO FIELD, PARTE C3 (docs/os-field/cliques-cadastros.md): O HISTÓRICO DO CADASTRO DO CLIENTE.
--
--   "cliente_alteracoes"   uma linha por gravação do cadastro do cliente: quem (usuário e nome), quando, a ação
--                          (CRIADO, ATUALIZADO, ARQUIVADO, DESARQUIVADO) e, em "alteracoes", a lista do que mudou
--                          (campo, rótulo, de, para). A aba Histórico do cliente só lê.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a FK guardada por conname.
-- Nenhum INSERT, nenhum UPDATE: a tabela nasce vazia (os clientes de antes mostram só a criação, pela data do cadastro).
-- Não usa `prisma migrate`. Sem a tabela, o cadastro continua gravando normalmente (o histórico é que fica sem a linha).
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-29_cliente_alteracoes.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "cliente_alteracoes" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "cliente_id" TEXT NOT NULL,
  "acao" TEXT NOT NULL,
  "usuario_id" TEXT,
  "usuario_nome" TEXT,
  "alteracoes" JSONB NOT NULL DEFAULT '[]',
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cliente_alteracoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "cliente_alteracoes_cliente_id_criado_em_idx" ON "cliente_alteracoes" ("cliente_id", "criado_em");
CREATE INDEX IF NOT EXISTS "cliente_alteracoes_empresa_id_idx" ON "cliente_alteracoes" ("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cliente_alteracoes_cliente_id_fkey') THEN
    ALTER TABLE "cliente_alteracoes" ADD CONSTRAINT "cliente_alteracoes_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
