-- TROCA DO E-MAIL DE LOGIN (Configurações › Usuários): o pedido, até a pessoa confirmar pelo link mandado ao novo e-mail.
-- Docs: docs/convite-acesso.md. Código: lib/acesso/troca-email.ts.
--
--   Tabela NOVA: "trocas_email_login" (nasce vazia). Uma linha por pedido: empresa, login, e-mail atual, e-mail novo,
--   quem pediu, quando, até quando vale e como terminou (confirmado, substituído, cancelado, não enviado).
--   O token NUNCA é gravado: só o hash dele (sha256) em "token_hash".
--   Apagar a empresa ou o login apaga os pedidos dele (ON DELETE CASCADE); apagar quem pediu só esvazia
--   "pedido_por_id" (ON DELETE SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e cada chave estrangeira só
-- se ainda não existe. Nenhuma tabela existente muda, nenhum INSERT/UPDATE/DELETE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-20_troca_email_login.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "trocas_email_login" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "email_atual" TEXT NOT NULL,
    "email_novo" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "pedido_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "encerrado_em" TIMESTAMP(3),
    "encerrado_motivo" TEXT,

    CONSTRAINT "trocas_email_login_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "trocas_email_login_token_hash_key" ON "trocas_email_login"("token_hash");
CREATE INDEX IF NOT EXISTS "trocas_email_login_usuario_id_criado_em_idx" ON "trocas_email_login"("usuario_id", "criado_em");
CREATE INDEX IF NOT EXISTS "trocas_email_login_empresa_id_idx" ON "trocas_email_login"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trocas_email_login_empresa_id_fkey' AND conrelid = to_regclass('"trocas_email_login"')
  ) THEN
    ALTER TABLE "trocas_email_login" ADD CONSTRAINT "trocas_email_login_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trocas_email_login_usuario_id_fkey' AND conrelid = to_regclass('"trocas_email_login"')
  ) THEN
    ALTER TABLE "trocas_email_login" ADD CONSTRAINT "trocas_email_login_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trocas_email_login_pedido_por_id_fkey' AND conrelid = to_regclass('"trocas_email_login"')
  ) THEN
    ALTER TABLE "trocas_email_login" ADD CONSTRAINT "trocas_email_login_pedido_por_id_fkey"
      FOREIGN KEY ("pedido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
