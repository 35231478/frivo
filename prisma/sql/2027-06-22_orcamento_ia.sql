-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FRIVO IA, FASE 3, ENTREGA A (20/12) — "Elaborar com a IA" no orçamento
--
-- 1. orcamento_ia_documentos: os documentos que a pessoa manda para a IA ler (projeto em PDF, memorial,
--    termo de referência, planilha do cliente, edital). Ficam presos ao orçamento, mas são internos: não
--    entram na proposta, no portal nem no limite de anexos da proposta (orcamento_anexos não muda).
-- 2. orcamento_ia_documento_partes: o arquivo chega em partes (a hospedagem recusa corpo acima de ~4,5 MB);
--    sem o armazenamento ligado, as partes são o próprio arquivo.
-- 3. orcamento_ia_mensagens: o histórico da conversa, salvo no orçamento, com as citações (documento e página).
-- 4. ia_uso: de onde veio a pergunta (origem, padrão 'chat') e o orçamento, para separar o custo desta frente.
-- 5. configuracoes.ia_limite_mensal_usd: o teto de gasto da IA por mês da empresa (vazio = o padrão do sistema).
--
-- Aditivo e idempotente: três tabelas novas, colunas novas opcionais (ou com padrão), índices e chaves.
-- Nenhum UPDATE, nenhum DELETE; as linhas que já existem em ia_uso ficam com origem 'chat'. Rodar de novo
-- não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-22_orcamento_ia.sql
--
-- Para desfazer:
--   DROP TABLE "orcamento_ia_documento_partes"; DROP TABLE "orcamento_ia_documentos"; DROP TABLE "orcamento_ia_mensagens";
--   ALTER TABLE "ia_uso" DROP COLUMN "origem", DROP COLUMN "orcamento_id";
--   ALTER TABLE "configuracoes" DROP COLUMN "ia_limite_mensal_usd";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "orcamento_ia_documentos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "orcamento_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "paginas" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ENVIANDO',
    "erro" TEXT,
    "sha256" TEXT,
    "chave_arquivo" TEXT,
    "ia_arquivo_id" TEXT,
    "ia_arquivo_em" TIMESTAMP(3),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_ia_documentos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "orcamento_ia_documento_partes" (
    "id" TEXT NOT NULL,
    "documento_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "orcamento_ia_documento_partes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "orcamento_ia_mensagens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "orcamento_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "papel" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "citacoes" JSONB,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_ia_mensagens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "orcamento_ia_documentos_orcamento_id_criado_em_idx" ON "orcamento_ia_documentos" ("orcamento_id", "criado_em");
CREATE INDEX IF NOT EXISTS "orcamento_ia_documentos_empresa_id_idx" ON "orcamento_ia_documentos" ("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "orcamento_ia_documento_partes_documento_id_ordem_key" ON "orcamento_ia_documento_partes" ("documento_id", "ordem");
CREATE INDEX IF NOT EXISTS "orcamento_ia_mensagens_orcamento_id_criado_em_idx" ON "orcamento_ia_mensagens" ("orcamento_id", "criado_em");
CREATE INDEX IF NOT EXISTS "orcamento_ia_mensagens_empresa_id_idx" ON "orcamento_ia_mensagens" ("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_documentos_empresa_id_fkey') THEN
    ALTER TABLE "orcamento_ia_documentos" ADD CONSTRAINT "orcamento_ia_documentos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_documentos_orcamento_id_fkey') THEN
    ALTER TABLE "orcamento_ia_documentos" ADD CONSTRAINT "orcamento_ia_documentos_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_documento_partes_documento_id_fkey') THEN
    ALTER TABLE "orcamento_ia_documento_partes" ADD CONSTRAINT "orcamento_ia_documento_partes_documento_id_fkey"
      FOREIGN KEY ("documento_id") REFERENCES "orcamento_ia_documentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_mensagens_empresa_id_fkey') THEN
    ALTER TABLE "orcamento_ia_mensagens" ADD CONSTRAINT "orcamento_ia_mensagens_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_mensagens_orcamento_id_fkey') THEN
    ALTER TABLE "orcamento_ia_mensagens" ADD CONSTRAINT "orcamento_ia_mensagens_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "ia_uso" ADD COLUMN IF NOT EXISTS "origem" TEXT NOT NULL DEFAULT 'chat';
ALTER TABLE "ia_uso" ADD COLUMN IF NOT EXISTS "orcamento_id" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ia_limite_mensal_usd" DECIMAL(10,2);

COMMIT;

-- Conferir:
-- SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'orcamento_ia_%';
-- SELECT column_name, data_type, column_default FROM information_schema.columns
--  WHERE (table_name = 'ia_uso' AND column_name IN ('origem', 'orcamento_id'))
--     OR (table_name = 'configuracoes' AND column_name = 'ia_limite_mensal_usd');
