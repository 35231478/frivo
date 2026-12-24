-- Cadastro público da empresa (/teste-gratis): o pedido espera aqui a confirmação do e-mail.
-- Só aditivo e idempotente: cria uma tabela nova; não toca em tabela nem em dado existente.
BEGIN;

CREATE TABLE IF NOT EXISTS "cadastros_publicos" (
  "id" TEXT NOT NULL,
  "cnpj" TEXT NOT NULL,
  "razao_social" TEXT NOT NULL,
  "nome_fantasia" TEXT,
  "email_empresa" TEXT NOT NULL,
  "telefone" TEXT,
  "nome" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "plano_id" TEXT NOT NULL,
  "cupom" TEXT,
  "token_hash" TEXT NOT NULL,
  "expira_em" TIMESTAMP(3) NOT NULL,
  "confirmado_em" TIMESTAMP(3),
  "empresa_id" TEXT,
  "aceite_termos_em" TIMESTAMP(3) NOT NULL,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cadastros_publicos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cadastros_publicos_token_hash_key" ON "cadastros_publicos"("token_hash");
CREATE INDEX IF NOT EXISTS "cadastros_publicos_cnpj_idx" ON "cadastros_publicos"("cnpj");
CREATE INDEX IF NOT EXISTS "cadastros_publicos_email_idx" ON "cadastros_publicos"("email");
CREATE INDEX IF NOT EXISTS "cadastros_publicos_criado_em_idx" ON "cadastros_publicos"("criado_em");

COMMIT;
