-- FOTOS FORA DO BANCO (parte b): a foto NOVA do serviço adicional também vai para o armazenamento de arquivos.
--
--   "servicos_adicionais_fotos" (tabela existente) ganha a referência ao armazenamento, no MESMO padrão de
--   fotos_atendimento (prisma/sql/2027-04-12_fotos_atendimento_arquivo.sql):
--     - "chave_arquivo": onde a foto mora no armazenamento. Com chave, "url" fica VAZIA (''); sem chave, a foto
--       continua em "url", como antes;
--     - "chave_miniatura": a miniatura da foto no armazenamento (grade do link do relatório);
--     - "sha256": o hash da foto gravada;
--     - "tamanho": os bytes da foto nas linhas novas; nula nas antigas;
--     - "arquivo_pendente": o armazenamento falhou (ou estava desligado) e a foto ficou no banco: migrar depois.
--   Índice em "chave_arquivo" (a conferência "alguma linha aponta para esta chave?").
--
-- "url" continua TEXT NOT NULL: o vazio ('') já cabe na regra de hoje.
-- Nenhuma linha que já existe muda (as colunas novas nascem nulas, e arquivo_pendente falso). Nada é apagado.
-- As fotos antigas continuam no banco (movê-las é a parte c).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-17_servicos_adicionais_fotos_arquivo.sql

BEGIN;

ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "chave_miniatura" TEXT;
ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "tamanho" INTEGER;
ALTER TABLE "servicos_adicionais_fotos" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "servicos_adicionais_fotos_chave_arquivo_idx" ON "servicos_adicionais_fotos"("chave_arquivo");

COMMIT;
