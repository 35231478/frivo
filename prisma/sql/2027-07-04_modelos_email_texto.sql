-- Modelos de e-mail em texto comum: o remetente fixo do modelo e o corpo guardado antes de uma troca que perderia formatação.
-- SÓ ADITIVO: duas colunas novas, vazias, em "email_templates". Não muda nenhum modelo gravado.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Aplicar ANTES do deploy do PR.
BEGIN;

-- NULL = o remetente de Configurações › E-mail (o padrão)
ALTER TABLE "email_templates" ADD COLUMN IF NOT EXISTS "remetente_email" TEXT;
-- O corpo que a empresa tinha (HTML), para "Recuperar o texto anterior"
ALTER TABLE "email_templates" ADD COLUMN IF NOT EXISTS "corpo_anterior" TEXT;

COMMIT;

-- Conferência (só leitura):
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'email_templates' AND column_name IN ('remetente_email','corpo_anterior');
