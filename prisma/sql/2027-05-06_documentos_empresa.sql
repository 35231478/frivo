-- Documentos da empresa (Licitações, fase 1, decisão de 08/12): o cofre de certidões, contrato social, balanços e
-- alvarás com validade e aviso antes de vencer. Emissão MANUAL: cada tipo tem o site oficial; a pessoa baixa, anexa
-- e informa a validade.
--
--   Tabelas NOVAS: "documentos_empresa" e "documentos_empresa_config" (nascem vazias).
--   O módulo "documentosEmpresa" nasce DESLIGADO (padraoDesligado no catálogo): nenhuma linha em
--   "empresa_modulos" é criada aqui.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as chaves estrangeiras só
-- se ainda não existem. Nenhuma tabela existente muda. Nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_documentos_empresa.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "documentos_empresa" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "numero" TEXT,
    "emitido_em" DATE,
    "valido_ate" DATE,
    "responsavel_id" TEXT,
    "observacao" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "arquivo_nome" TEXT,
    "arquivo_tipo" TEXT,
    "arquivo_tamanho" INTEGER,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "substituido_por_id" TEXT,
    "substituido_em" TIMESTAMP(3),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documentos_empresa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "documentos_empresa_config" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "aviso_dias" INTEGER NOT NULL DEFAULT 15,
    "sites" JSONB NOT NULL DEFAULT '{}',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documentos_empresa_config_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "documentos_empresa_empresa_id_tipo_idx" ON "documentos_empresa"("empresa_id", "tipo");
CREATE INDEX IF NOT EXISTS "documentos_empresa_empresa_id_valido_ate_idx" ON "documentos_empresa"("empresa_id", "valido_ate");
CREATE UNIQUE INDEX IF NOT EXISTS "documentos_empresa_config_empresa_id_key" ON "documentos_empresa_config"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documentos_empresa_empresa_id_fkey' AND conrelid = to_regclass('"documentos_empresa"')
  ) THEN
    ALTER TABLE "documentos_empresa" ADD CONSTRAINT "documentos_empresa_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documentos_empresa_responsavel_id_fkey' AND conrelid = to_regclass('"documentos_empresa"')
  ) THEN
    ALTER TABLE "documentos_empresa" ADD CONSTRAINT "documentos_empresa_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documentos_empresa_substituido_por_id_fkey' AND conrelid = to_regclass('"documentos_empresa"')
  ) THEN
    ALTER TABLE "documentos_empresa" ADD CONSTRAINT "documentos_empresa_substituido_por_id_fkey"
      FOREIGN KEY ("substituido_por_id") REFERENCES "documentos_empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documentos_empresa_config_empresa_id_fkey' AND conrelid = to_regclass('"documentos_empresa_config"')
  ) THEN
    ALTER TABLE "documentos_empresa_config" ADD CONSTRAINT "documentos_empresa_config_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
