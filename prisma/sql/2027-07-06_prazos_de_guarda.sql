-- LGPD: prazos de guarda por assunto, configurados pelo dono do Frivo (docs/prazos-de-guarda.md).
-- SÓ ADITIVO: uma coluna nova com padrão. Não muda nem apaga nenhum dado existente. Idempotente.
-- Aplicar ANTES do deploy e DEPOIS de 2027-07-05_encerramento_conta.sql (é ele que cria a tabela).
ALTER TABLE "plataforma_config" ADD COLUMN IF NOT EXISTS "prazos_guarda" JSONB NOT NULL DEFAULT '{}';
