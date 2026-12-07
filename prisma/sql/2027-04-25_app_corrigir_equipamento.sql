-- SEGUNDA RODADA DO APP, item 11 (A24): o técnico corrige os dados do equipamento pela ficha do app.
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, com padrão:
--     - "app_corrigir_equipamento": o que o "Corrigir" da ficha faz nesta empresa. Texto validado no código
--       (lib/tecnico/corrigir-equipamento): 'CONFERENCIA' (vale na hora e o escritório confere), 'SUGERIR' (não muda o
--       cadastro: o escritório aceita ou recusa) ou 'NAO' (o "Corrigir" não aparece). As empresas que já existem ficam
--       com 'SUGERIR', o padrão de fábrica (nada muda no cadastro sem o escritório).
--
--   Tabela NOVA (nasce vazia):
--     - "equipamento_correcoes": cada correção feita pelo app, com o antes e o depois de cada campo, quem, quando e em
--       qual OS/atividade. É o histórico do equipamento e a fila do escritório (a conferir / a aceitar). Não existia
--       histórico de equipamento no banco: nada é copiado para cá.
--   Apagar a empresa ou o equipamento apaga as linhas dele (CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se ainda não existem. Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-25_app_corrigir_equipamento.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_corrigir_equipamento" TEXT NOT NULL DEFAULT 'SUGERIR';

CREATE TABLE IF NOT EXISTS "equipamento_correcoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "equipamento_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "modo" TEXT NOT NULL,
    "situacao" TEXT NOT NULL,
    "campos" JSONB NOT NULL,
    "ignorados" JSONB,
    "fotos" TEXT[],
    "aviso" TEXT,
    "usuario_id" TEXT,
    "ordem_servico_id" TEXT,
    "atividade_id" TEXT,
    "feito_em" TIMESTAMP(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidido_por_id" TEXT,
    "decidido_em" TIMESTAMP(3),
    "decisao_motivo" TEXT,
    CONSTRAINT "equipamento_correcoes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "equipamento_correcoes_client_id_key" ON "equipamento_correcoes"("client_id");
CREATE INDEX IF NOT EXISTS "equipamento_correcoes_empresa_id_situacao_idx" ON "equipamento_correcoes"("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "equipamento_correcoes_equipamento_id_idx" ON "equipamento_correcoes"("equipamento_id");

DO $$ BEGIN
  -- as chaves desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_correcoes_empresa_id_fkey' AND conrelid = '"equipamento_correcoes"'::regclass) THEN
    ALTER TABLE "equipamento_correcoes" ADD CONSTRAINT "equipamento_correcoes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_correcoes_equipamento_id_fkey' AND conrelid = '"equipamento_correcoes"'::regclass) THEN
    ALTER TABLE "equipamento_correcoes" ADD CONSTRAINT "equipamento_correcoes_equipamento_id_fkey"
      FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
