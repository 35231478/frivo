-- Contrato com órgão público ou Sistema S, bloco 2: os empenhos (com o saldo) e o motivo da glosa.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): tabela nova, duas colunas vazias em medicoes, índices e chaves
-- guardadas por duplicate_object. Nenhuma linha existente muda. O saldo não é gravado: valor - anulado - faturas ligadas.
-- APLICAR ANTES do deploy: o código lê a fatura inteira e espera as colunas novas. Não depende dos outros blocos.

BEGIN;

CREATE TABLE IF NOT EXISTS "contrato_empenhos" (
  "id"               TEXT          NOT NULL,
  "empresa_id"       TEXT          NOT NULL,
  "contrato_id"      TEXT          NOT NULL,
  "numero"           TEXT          NOT NULL,
  "tipo"             TEXT,                      -- ORDINARIO | ESTIMATIVO | GLOBAL
  "data"             DATE          NOT NULL,
  "valor"            DECIMAL(14,2) NOT NULL,
  "valor_anulado"    DECIMAL(14,2) NOT NULL DEFAULT 0,
  "observacao"       TEXT,
  "arquivo_nome"     TEXT,
  "arquivo_tipo"     TEXT,
  "arquivo_tamanho"  INTEGER,
  "conteudo"         TEXT          NOT NULL DEFAULT '',
  "chave_arquivo"    TEXT,
  "sha256"           TEXT,
  "arquivo_pendente" BOOLEAN       NOT NULL DEFAULT false,
  "criado_por_id"    TEXT,
  "criado_em"        TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"    TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contrato_empenhos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "contrato_empenhos_contrato_id_numero_key" ON "contrato_empenhos" ("contrato_id", "numero");
CREATE INDEX IF NOT EXISTS "contrato_empenhos_empresa_id_idx" ON "contrato_empenhos" ("empresa_id");
DO $$ BEGIN
  ALTER TABLE "contrato_empenhos" ADD CONSTRAINT "contrato_empenhos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "contrato_empenhos" ADD CONSTRAINT "contrato_empenhos_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- De qual empenho a fatura sai, e o porquê da glosa (o dinheiro da glosa continua no desconto da fatura)
ALTER TABLE "medicoes" ADD COLUMN IF NOT EXISTS "empenho_id"   TEXT;
ALTER TABLE "medicoes" ADD COLUMN IF NOT EXISTS "glosa_motivo" TEXT;
CREATE INDEX IF NOT EXISTS "medicoes_empenho_id_idx" ON "medicoes" ("empenho_id");
DO $$ BEGIN
  ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_empenho_id_fkey" FOREIGN KEY ("empenho_id") REFERENCES "contrato_empenhos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;

-- Conferência (só leitura): 19 colunas em contrato_empenhos e 2 em medicoes
-- SELECT table_name, count(*) FROM information_schema.columns
--  WHERE table_name = 'contrato_empenhos' OR (table_name = 'medicoes' AND column_name IN ('empenho_id','glosa_motivo')) GROUP BY 1;
