-- TESTE DE CAMPO 05/12 (PR R1): as fotos do atendimento (fotos_atendimento) também fora do banco.
--
--   "fotos_atendimento" (tabela existente) ganha a referência ao armazenamento de arquivos, no MESMO padrão de
--   os_comentarios_fotos e os_anexos (prisma/sql/2027-03-01_arquivos_fora_do_banco.sql):
--     - "chave_arquivo": onde a foto mora no armazenamento. Com chave, "url" fica VAZIA (''); sem chave, a foto
--       continua em "url", como antes;
--     - "chave_miniatura": a miniatura da foto no armazenamento (para a página do relatório e as listas);
--     - "sha256": o hash da foto gravada, conferido ao gravar (e de novo antes de esvaziar "url" na migração);
--     - "tamanho": os bytes da foto nas linhas novas (a rota manda ao endereço assinado acima do limite); nula nas
--       antigas até a migração;
--     - "arquivo_pendente": o armazenamento falhou (ou estava desligado) e a foto ficou no banco: migrar depois.
--   Índice em "chave_arquivo" (a conferência "alguma linha aponta para esta chave?").
--
-- "url" continua TEXT NOT NULL: o vazio ('') já cabe na regra de hoje, então ela nem muda.
-- Nenhuma linha que já existe muda (as colunas novas nascem nulas, e arquivo_pendente falso). Nada é apagado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`. A cópia das fotos antigas é outro passo (scripts/migrar-fotos-atendimento.ts,
-- docs/migracao-fotos-atendimento.md), só com o OK do dono.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_fotos_atendimento_arquivo.sql

BEGIN;

ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;
ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "chave_miniatura" TEXT;
ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "sha256" TEXT;
ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "tamanho" INTEGER;
ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "fotos_atendimento_chave_arquivo_idx" ON "fotos_atendimento"("chave_arquivo");

COMMIT;
