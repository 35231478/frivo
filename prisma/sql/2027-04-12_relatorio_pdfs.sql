-- TESTE DE CAMPO 05/12 (PR R1): o PDF do relatório da ATIVIDADE guardado no armazenamento de arquivos.
--
--   Tabela NOVA: "relatorio_pdfs" (nasce vazia). Uma linha por atividade ("atividade_id" único):
--     - "chave_arquivo": onde o PDF está no armazenamento privado (lib/arquivos; a chave começa pela empresa);
--     - "versao": o sha256 do que entrou no PDF. Mesma versão, o arquivo guardado é entregue de novo (não regera a
--       cada clique); mudou (foto, resposta, aceite), gera outro, troca a chave aqui e apaga o anterior;
--     - "tamanho": bytes do PDF (acima do limite de resposta, a rota manda ao endereço assinado).
--   Apagar a atividade apaga a linha (ON DELETE CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a chave estrangeira só se
-- ainda não existe. Nenhuma tabela existente muda, nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_relatorio_pdfs.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "relatorio_pdfs" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "chave_arquivo" TEXT NOT NULL,
    "versao" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "relatorio_pdfs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_pdfs_atividade_id_key" ON "relatorio_pdfs"("atividade_id");
CREATE INDEX IF NOT EXISTS "relatorio_pdfs_empresa_id_idx" ON "relatorio_pdfs"("empresa_id");
CREATE INDEX IF NOT EXISTS "relatorio_pdfs_chave_arquivo_idx" ON "relatorio_pdfs"("chave_arquivo");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'relatorio_pdfs_atividade_id_fkey' AND conrelid = to_regclass('"relatorio_pdfs"')
  ) THEN
    ALTER TABLE "relatorio_pdfs" ADD CONSTRAINT "relatorio_pdfs_atividade_id_fkey"
      FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
