-- FOTOS FORA DO BANCO (parte b): o anexo NOVO da proposta (foto enviada, foto copiada da OS, datasheet) vai para o
-- armazenamento de arquivos.
--
--   "orcamento_anexos" (tabela existente) ganha a referência ao armazenamento, no MESMO padrão de os_anexos
--   (prisma/sql/2027-03-01_arquivos_fora_do_banco.sql):
--     - "chave_arquivo": onde o arquivo mora no armazenamento. Com chave, "conteudo" fica VAZIO (''); sem chave, o
--       arquivo continua em "conteudo", como antes;
--     - "sha256": o hash do arquivo gravado, conferido ao gravar;
--     - "arquivo_pendente": o armazenamento falhou (ou estava desligado) e o arquivo ficou no banco: migrar depois.
--   Índice em "chave_arquivo" (a conferência "alguma linha aponta para esta chave?").
--
-- "conteudo" continua TEXT NOT NULL: o vazio ('') já cabe na regra de hoje.
-- Nenhuma linha que já existe muda (as colunas novas nascem nulas, e arquivo_pendente falso). Nada é apagado.
-- Os anexos antigos continuam no banco (movê-los é a parte c).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-18_orcamento_anexos_arquivo.sql

BEGIN;

ALTER TABLE "orcamento_anexos" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "orcamento_anexos" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "orcamento_anexos" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "orcamento_anexos_chave_arquivo_idx" ON "orcamento_anexos"("chave_arquivo");

COMMIT;
