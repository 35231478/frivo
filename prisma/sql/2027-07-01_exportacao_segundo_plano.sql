-- Saída dos dados (22/12): a exportação dos dados da empresa EM SEGUNDO PLANO, com link que vence e o registro de quem
-- baixou (Configurações > Exportar dados).
--
--   "exportacoes_dados"            ganha colunas: situacao (NA_FILA, GERANDO, PRONTA, FALHOU; nula nas antigas, que
--                                  eram baixadas na hora), com_fotos, iniciada_em, expira_em, tamanho_bytes e avisos.
--   "exportacoes_dados_partes"     o ZIP pronto, em partes de até 8 MB na ordem (no armazenamento, pela chave; sem ele,
--                                  aqui mesmo). Apagadas quando o link vence.
--   "exportacoes_dados_downloads"  cada download: quem, quando, IP e navegador.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN / CREATE TABLE / INDEX IF NOT EXISTS e as chaves
-- estrangeiras. Nenhum INSERT, nenhum UPDATE. As colunas novas são nulas ou têm padrão (com_fotos = false, avisos
-- vazio): as exportações que já existem ficam como estão. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-01_exportacao_segundo_plano.sql

BEGIN;

ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "situacao"      TEXT;
ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "com_fotos"     BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "iniciada_em"   TIMESTAMP(3);
ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "expira_em"     TIMESTAMP(3);
ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "tamanho_bytes" BIGINT;
ALTER TABLE "exportacoes_dados" ADD COLUMN IF NOT EXISTS "avisos"        TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE IF NOT EXISTS "exportacoes_dados_partes" (
  "id"            TEXT NOT NULL,
  "exportacao_id" TEXT NOT NULL,
  "empresa_id"    TEXT NOT NULL,
  "ordem"         INTEGER NOT NULL,
  "tamanho"       INTEGER NOT NULL,
  "chave_arquivo" TEXT,
  "conteudo"      BYTEA,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exportacoes_dados_partes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "exportacoes_dados_partes_exportacao_id_ordem_key" ON "exportacoes_dados_partes" ("exportacao_id", "ordem");
CREATE INDEX IF NOT EXISTS "exportacoes_dados_partes_empresa_id_idx" ON "exportacoes_dados_partes" ("empresa_id");

CREATE TABLE IF NOT EXISTS "exportacoes_dados_downloads" (
  "id"            TEXT NOT NULL,
  "exportacao_id" TEXT NOT NULL,
  "empresa_id"    TEXT NOT NULL,
  "usuario_id"    TEXT NOT NULL,
  "usuario_nome"  TEXT NOT NULL,
  "ip"            TEXT,
  "navegador"     TEXT,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exportacoes_dados_downloads_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "exportacoes_dados_downloads_exportacao_id_criado_em_idx" ON "exportacoes_dados_downloads" ("exportacao_id", "criado_em");
CREATE INDEX IF NOT EXISTS "exportacoes_dados_downloads_empresa_id_idx" ON "exportacoes_dados_downloads" ("empresa_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exportacoes_dados_partes_exportacao_id_fkey' AND conrelid = to_regclass('"exportacoes_dados_partes"')) THEN
    ALTER TABLE "exportacoes_dados_partes" ADD CONSTRAINT "exportacoes_dados_partes_exportacao_id_fkey"
      FOREIGN KEY ("exportacao_id") REFERENCES "exportacoes_dados"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exportacoes_dados_partes_empresa_id_fkey' AND conrelid = to_regclass('"exportacoes_dados_partes"')) THEN
    ALTER TABLE "exportacoes_dados_partes" ADD CONSTRAINT "exportacoes_dados_partes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exportacoes_dados_downloads_exportacao_id_fkey' AND conrelid = to_regclass('"exportacoes_dados_downloads"')) THEN
    ALTER TABLE "exportacoes_dados_downloads" ADD CONSTRAINT "exportacoes_dados_downloads_exportacao_id_fkey"
      FOREIGN KEY ("exportacao_id") REFERENCES "exportacoes_dados"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exportacoes_dados_downloads_empresa_id_fkey' AND conrelid = to_regclass('"exportacoes_dados_downloads"')) THEN
    ALTER TABLE "exportacoes_dados_downloads" ADD CONSTRAINT "exportacoes_dados_downloads_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
