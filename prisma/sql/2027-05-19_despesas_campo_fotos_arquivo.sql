-- FOTOS FORA DO BANCO (parte b): a foto NOVA do cupom da despesa de campo vai para o armazenamento de arquivos.
--
--   "despesas_campo_fotos" (tabela existente) ganha a referência ao armazenamento, no MESMO padrão de os_anexos
--   (prisma/sql/2027-03-01_arquivos_fora_do_banco.sql):
--     - "chave_arquivo": onde a foto mora no armazenamento. Com chave, "conteudo" fica VAZIO (''); sem chave, a foto
--       continua em "conteudo", como antes;
--     - "sha256": o hash da foto gravada, conferido ao gravar (e usado para saber se a foto da correção é a mesma);
--     - "arquivo_pendente": o armazenamento falhou (ou estava desligado) e a foto ficou no banco: migrar depois.
--   Índice em "chave_arquivo" (a conferência "alguma linha aponta para esta chave?").
--
-- "conteudo" continua TEXT NOT NULL: o vazio ('') já cabe na regra de hoje.
-- Nenhuma linha que já existe muda (as colunas novas nascem nulas, e arquivo_pendente falso). Nada é apagado.
-- As fotos antigas continuam no banco (movê-las é a parte c).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-19_despesas_campo_fotos_arquivo.sql

BEGIN;

ALTER TABLE "despesas_campo_fotos" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "despesas_campo_fotos" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "despesas_campo_fotos" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "despesas_campo_fotos_chave_arquivo_idx" ON "despesas_campo_fotos"("chave_arquivo");

COMMIT;
