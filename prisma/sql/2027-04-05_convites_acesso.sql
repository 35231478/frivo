-- CONVITE DE ACESSO POR E-MAIL — o link de uso único para a pessoa criar a própria senha (Acesso ao app do
-- colaborador e Configurações › Usuários). Docs: docs/convite-acesso.md.
--
--   Tabela NOVA: "convites_acesso" (nasce vazia). Uma linha por convite enviado: empresa, login convidado, quem
--   enviou, quando, até quando vale e como terminou (usado, substituído, cancelado, bloqueado…).
--   O token NUNCA é gravado: só o hash dele (sha256) em "token_hash". Senha nenhuma passa por aqui.
--   Apagar a empresa ou o login apaga os convites dele (ON DELETE CASCADE); apagar quem enviou só esvazia
--   "enviado_por_id" (ON DELETE SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e cada chave estrangeira só
-- se ainda não existe. Nenhuma tabela existente muda, nenhum UPDATE/DELETE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-05_convites_acesso.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "convites_acesso" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "enviado_por_id" TEXT,
    "email_enviado" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "encerrado_em" TIMESTAMP(3),
    "encerrado_motivo" TEXT,

    CONSTRAINT "convites_acesso_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "convites_acesso_token_hash_key" ON "convites_acesso"("token_hash");
CREATE INDEX IF NOT EXISTS "convites_acesso_usuario_id_criado_em_idx" ON "convites_acesso"("usuario_id", "criado_em");
CREATE INDEX IF NOT EXISTS "convites_acesso_empresa_id_idx" ON "convites_acesso"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'convites_acesso_empresa_id_fkey' AND conrelid = to_regclass('"convites_acesso"')
  ) THEN
    ALTER TABLE "convites_acesso" ADD CONSTRAINT "convites_acesso_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'convites_acesso_usuario_id_fkey' AND conrelid = to_regclass('"convites_acesso"')
  ) THEN
    ALTER TABLE "convites_acesso" ADD CONSTRAINT "convites_acesso_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'convites_acesso_enviado_por_id_fkey' AND conrelid = to_regclass('"convites_acesso"')
  ) THEN
    ALTER TABLE "convites_acesso" ADD CONSTRAINT "convites_acesso_enviado_por_id_fkey"
      FOREIGN KEY ("enviado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
