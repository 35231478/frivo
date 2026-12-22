-- RELATÓRIO ÚNICO, passo (e): o PDF do relatório da OS guardado no armazenamento de arquivos.
--
--   Tabela NOVA: "relatorio_os_pdfs" (nasce vazia). Uma linha por relatório da OS ("relatorio_id" único):
--     - "chave_arquivo": onde o PDF está no armazenamento privado (lib/arquivos; a chave começa pela empresa);
--     - "versao": o sha256 do que entrou no PDF (todas as atividades concluídas, fotos, aceite). Mesma versão, o
--       arquivo guardado é entregue de novo; mudou (outra atividade concluiu, foto, aceite), gera outro, troca a
--       chave aqui e apaga o anterior;
--     - "tamanho": bytes do PDF.
--   Apagar o relatório apaga a linha (ON DELETE CASCADE).
--   Enquanto a tabela não existe, o PDF sai gerado na hora (sem guardar): rodar antes ou depois do merge não quebra.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a chave estrangeira só se
-- ainda não existe na própria tabela. Nenhuma tabela existente muda, nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_relatorio_os_pdfs.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "relatorio_os_pdfs" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "relatorio_id" TEXT NOT NULL,
    "chave_arquivo" TEXT NOT NULL,
    "versao" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "relatorio_os_pdfs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_os_pdfs_relatorio_id_key" ON "relatorio_os_pdfs"("relatorio_id");
CREATE INDEX IF NOT EXISTS "relatorio_os_pdfs_empresa_id_idx" ON "relatorio_os_pdfs"("empresa_id");
CREATE INDEX IF NOT EXISTS "relatorio_os_pdfs_chave_arquivo_idx" ON "relatorio_os_pdfs"("chave_arquivo");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'relatorio_os_pdfs_relatorio_id_fkey' AND conrelid = to_regclass('"relatorio_os_pdfs"')
  ) THEN
    ALTER TABLE "relatorio_os_pdfs" ADD CONSTRAINT "relatorio_os_pdfs_relatorio_id_fkey"
      FOREIGN KEY ("relatorio_id") REFERENCES "relatorios_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
