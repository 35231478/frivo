-- ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- ARQUIVOS FORA DO BANCO — Fase 1 (gravar fora, ler dos dois). Aditivo e idempotente: pode rodar mais de uma vez
-- sem mudar nada. Plano: docs/armazenamento-fotos.md; passo a passo: docs/arquivos-fora-do-banco.md.
--
-- As fotos do chat (os_comentarios_fotos) e os anexos da OS (os_anexos) ganham a referência ao armazenamento de
-- arquivos (Vercel Blob privado):
--  - chave_arquivo: onde o arquivo mora no armazenamento (com chave, "conteudo" fica VAZIO; sem chave, o arquivo
--    continua em "conteudo", como antes);
--  - chave_miniatura: a miniatura no armazenamento (no chat; a miniatura do banco continua, o app offline a usa);
--  - sha256: o hash do arquivo gravado, conferido ao gravar;
--  - arquivo_pendente: o armazenamento falhou (ou estava desligado) e o arquivo ficou no banco — migrar depois.
--
-- "conteudo" continua TEXT NOT NULL: o vazio ('') já cabe na regra de hoje, então ela nem muda.
-- Nenhuma linha que já existe muda (as colunas novas nascem nulas, e arquivo_pendente falso). Nada é apagado.
-- Nenhum perfil de acesso é alterado.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- Fotos do chat
ALTER TABLE "os_comentarios_fotos" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "os_comentarios_fotos" ADD COLUMN IF NOT EXISTS "chave_miniatura" TEXT;
ALTER TABLE "os_comentarios_fotos" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "os_comentarios_fotos" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "os_comentarios_fotos_chave_arquivo_idx" ON "os_comentarios_fotos"("chave_arquivo");

-- Anexos da OS
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "chave_miniatura" TEXT;
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "os_anexos_chave_arquivo_idx" ON "os_anexos"("chave_arquivo");
