-- O e-mail de cobrança que volta: guarda o código do envio no Resend e quando o Frivo soube que o e-mail voltou.
-- Só acréscimo: duas colunas que nascem vazias e um índice. Idempotente. Nenhum INSERT, UPDATE ou DELETE.
-- Rodar ANTES de publicar: o sistema novo lê estas colunas.
ALTER TABLE "email_logs" ADD COLUMN IF NOT EXISTS "provedor_id" VARCHAR(100);
ALTER TABLE "email_logs" ADD COLUMN IF NOT EXISTS "devolvido_em" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "email_logs_provedor_id_idx" ON "email_logs" ("provedor_id");
