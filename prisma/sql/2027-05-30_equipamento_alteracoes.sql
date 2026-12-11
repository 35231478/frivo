-- CADASTROS IGUAIS AO FIELD, EQUIPAMENTOS (docs/os-field/cliques-cadastros.md): O HISTÓRICO DO CADASTRO DO EQUIPAMENTO.
--
--   "equipamento_alteracoes"   uma linha por gravação do cadastro do equipamento pelo escritório: quem (usuário e
--                              nome), quando, a ação (CRIADO, ATUALIZADO, INATIVADO, REATIVADO) e, em "alteracoes", a
--                              lista do que mudou (campo, rótulo, de, para). As correções feitas em campo continuam em
--                              "equipamento_alteracoes_campo". A aba Histórico do equipamento só lê as duas.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a FK guardada por conname.
-- Nenhum INSERT, nenhum UPDATE: a tabela nasce vazia (os equipamentos de antes mostram só o cadastro, pela data).
-- Não usa `prisma migrate`. Sem a tabela, o cadastro continua gravando normalmente (o histórico é que fica sem a linha).
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-30_equipamento_alteracoes.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "equipamento_alteracoes" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "equipamento_id" TEXT NOT NULL,
  "acao" TEXT NOT NULL,
  "usuario_id" TEXT,
  "usuario_nome" TEXT,
  "alteracoes" JSONB NOT NULL DEFAULT '[]',
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "equipamento_alteracoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "equipamento_alteracoes_equipamento_id_criado_em_idx" ON "equipamento_alteracoes" ("equipamento_id", "criado_em");
CREATE INDEX IF NOT EXISTS "equipamento_alteracoes_empresa_id_idx" ON "equipamento_alteracoes" ("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_alteracoes_equipamento_id_fkey') THEN
    ALTER TABLE "equipamento_alteracoes" ADD CONSTRAINT "equipamento_alteracoes_equipamento_id_fkey"
      FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
