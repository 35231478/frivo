-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NF-e DE PRODUTO, PR1 (21/12) — naturezas de operação e regras fiscais de saída
--
-- naturezas_operacao: a natureza da nota (venda a contribuinte, a não contribuinte, a órgão público; remessa para
--   conserto, em garantia; devolução de compra), com o CFOP para dentro e para fora do estado. Cada empresa recebe
--   as padrão na primeira vez que abre a lista (o sistema cria; este arquivo não insere nada).
-- regras_fiscais_produto: a tributação de saída (CFOP, CSOSN do Simples, CST de PIS e COFINS, IBS/CBS) para um
--   produto, para um NCM (o começo dele) ou para todos, numa natureza ou em todas, com prioridade.
--
-- Os dados fiscais do produto (NCM, CEST, origem, unidade tributável, EAN) JÁ existem na tabela produtos (vêm da
-- nota de compra): este PR só os deixa editáveis no cadastro. Nenhuma coluna nova em produtos.
--
-- Aditivo e idempotente: duas tabelas novas, índices e chaves. Nenhuma tabela que já existe muda. Rodar de novo
-- não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_nfe_regras_fiscais.sql
--
-- Para desfazer:
--   DROP TABLE "regras_fiscais_produto"; DROP TABLE "naturezas_operacao";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "naturezas_operacao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "destinatario" TEXT,
    "cfop_dentro_estado" TEXT NOT NULL,
    "cfop_fora_estado" TEXT NOT NULL,
    "consumidor_final" BOOLEAN NOT NULL DEFAULT false,
    "informacoes_complementares" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "naturezas_operacao_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "regras_fiscais_produto" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "natureza_id" TEXT,
    "produto_id" TEXT,
    "ncm" TEXT,
    "prioridade" INTEGER NOT NULL DEFAULT 0,
    "cfop" TEXT,
    "csosn" TEXT NOT NULL DEFAULT '102',
    "aliquota_credito_sn" DECIMAL(5,2),
    "cst_pis" TEXT NOT NULL DEFAULT '49',
    "cst_cofins" TEXT NOT NULL DEFAULT '49',
    "ibscbs_class_trib" TEXT,
    "observacao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "regras_fiscais_produto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "naturezas_operacao_empresa_id_nome_key" ON "naturezas_operacao" ("empresa_id", "nome");
CREATE INDEX IF NOT EXISTS "regras_fiscais_produto_empresa_id_idx" ON "regras_fiscais_produto" ("empresa_id");
CREATE INDEX IF NOT EXISTS "regras_fiscais_produto_natureza_id_idx" ON "regras_fiscais_produto" ("natureza_id");
CREATE INDEX IF NOT EXISTS "regras_fiscais_produto_produto_id_idx" ON "regras_fiscais_produto" ("produto_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'naturezas_operacao_empresa_id_fkey') THEN
    ALTER TABLE "naturezas_operacao" ADD CONSTRAINT "naturezas_operacao_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'regras_fiscais_produto_empresa_id_fkey') THEN
    ALTER TABLE "regras_fiscais_produto" ADD CONSTRAINT "regras_fiscais_produto_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'regras_fiscais_produto_natureza_id_fkey') THEN
    ALTER TABLE "regras_fiscais_produto" ADD CONSTRAINT "regras_fiscais_produto_natureza_id_fkey"
      FOREIGN KEY ("natureza_id") REFERENCES "naturezas_operacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'regras_fiscais_produto_produto_id_fkey') THEN
    ALTER TABLE "regras_fiscais_produto" ADD CONSTRAINT "regras_fiscais_produto_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir:
-- SELECT table_name, count(*) FROM information_schema.columns
--  WHERE table_name IN ('naturezas_operacao', 'regras_fiscais_produto') GROUP BY table_name;
--  (naturezas_operacao 12, regras_fiscais_produto 16)
