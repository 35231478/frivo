-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NF-e DE PRODUTO, PR3 (22/12) — a nota de produto emitida pelo PlugNotas (só o sandbox, nesta fase)
--
-- notas_fiscais_produto: a NF-e (venda, remessa ou devolução de produto), com o destinatário, o frete, a transportadora,
--   os totais, a série e o número (da série do PR2) e o que o PlugNotas devolveu (id, chave, protocolo, motivo).
--   Parte da receita (conta a receber) ou do orçamento aprovado. Número único por empresa, ambiente e série.
-- notas_fiscais_produto_itens: os itens, com a tributação que foi (CFOP, CSOSN, CST de PIS e COFINS).
-- notas_fiscais_produto_eventos: o histórico (envio, consulta, mudança de status, erro).
--
-- Aditivo e idempotente: três tabelas novas, os índices e as chaves delas. Nenhuma tabela que já existe muda. Rodar de
-- novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-28_nfe_notas_produto.sql
--
-- Para desfazer:
--   DROP TABLE "notas_fiscais_produto_eventos"; DROP TABLE "notas_fiscais_produto_itens"; DROP TABLE "notas_fiscais_produto";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "notas_fiscais_produto" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "conta_receber_id" TEXT,
    "orcamento_id" TEXT,
    "origem" TEXT NOT NULL,
    "ambiente" TEXT NOT NULL DEFAULT 'HOMOLOGACAO',
    "status" TEXT NOT NULL DEFAULT 'ENVIANDO',
    "natureza_id" TEXT,
    "natureza_nome" TEXT NOT NULL,
    "finalidade" INTEGER NOT NULL DEFAULT 1,
    "consumidor_final" BOOLEAN NOT NULL DEFAULT false,
    "serie_id" TEXT,
    "serie" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "dest_cpf_cnpj" VARCHAR(14) NOT NULL,
    "dest_nome" TEXT NOT NULL,
    "dest_inscricao_estadual" TEXT,
    "dest_indicador_ie" INTEGER NOT NULL,
    "dest_email" TEXT,
    "dest_uf" VARCHAR(2) NOT NULL,
    "valor_produtos" DECIMAL(12,2) NOT NULL,
    "valor_frete" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "valor_desconto" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "valor_total" DECIMAL(12,2) NOT NULL,
    "modalidade_frete" INTEGER NOT NULL DEFAULT 9,
    "transp_nome" TEXT,
    "transp_cpf_cnpj" VARCHAR(14),
    "transp_inscricao_estadual" TEXT,
    "transp_endereco" TEXT,
    "transp_cidade" TEXT,
    "transp_uf" VARCHAR(2),
    "volumes_quantidade" INTEGER,
    "volumes_especie" TEXT,
    "peso_liquido" DECIMAL(12,3),
    "peso_bruto" DECIMAL(12,3),
    "informacoes_complementares" TEXT,
    "ibscbs_class_trib" VARCHAR(6),
    "plugnotas_id" TEXT,
    "protocolo" TEXT,
    "chave" VARCHAR(44),
    "autorizada_em" TIMESTAMP(3),
    "motivo" TEXT,
    "consultas" INTEGER NOT NULL DEFAULT 0,
    "ultima_consulta_em" TIMESTAMP(3),
    "tentativa" INTEGER NOT NULL DEFAULT 0,
    "emitida_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notas_fiscais_produto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "notas_fiscais_produto_itens" (
    "id" TEXT NOT NULL,
    "nota_id" TEXT NOT NULL,
    "produto_id" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "ncm" VARCHAR(8) NOT NULL,
    "cest" VARCHAR(7),
    "gtin" VARCHAR(14),
    "origem" VARCHAR(1) NOT NULL,
    "cfop" VARCHAR(4) NOT NULL,
    "csosn" VARCHAR(3) NOT NULL,
    "aliquota_credito_sn" DECIMAL(5,2),
    "cst_pis" VARCHAR(2) NOT NULL,
    "cst_cofins" VARCHAR(2) NOT NULL,
    "regra_id" TEXT,
    "unidade" VARCHAR(6) NOT NULL,
    "unidade_tributavel" VARCHAR(6) NOT NULL,
    "quantidade" DECIMAL(12,4) NOT NULL,
    "valor_unitario" DECIMAL(14,4) NOT NULL,
    "valor_total" DECIMAL(12,2) NOT NULL,
    "valor_frete" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "valor_desconto" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "notas_fiscais_produto_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "notas_fiscais_produto_eventos" (
    "id" TEXT NOT NULL,
    "nota_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "tipo" TEXT NOT NULL,
    "status" TEXT,
    "mensagem" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notas_fiscais_produto_eventos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_produto_plugnotas_id_key" ON "notas_fiscais_produto"("plugnotas_id");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_empresa_id_status_idx" ON "notas_fiscais_produto"("empresa_id", "status");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_cliente_id_idx" ON "notas_fiscais_produto"("cliente_id");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_conta_receber_id_idx" ON "notas_fiscais_produto"("conta_receber_id");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_orcamento_id_idx" ON "notas_fiscais_produto"("orcamento_id");
CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_produto_empresa_id_ambiente_serie_numero_key" ON "notas_fiscais_produto"("empresa_id", "ambiente", "serie", "numero");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_itens_nota_id_idx" ON "notas_fiscais_produto_itens"("nota_id");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_eventos_nota_id_idx" ON "notas_fiscais_produto_eventos"("nota_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_empresa_id_fkey' AND conrelid = '"notas_fiscais_produto"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto" ADD CONSTRAINT "notas_fiscais_produto_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_cliente_id_fkey' AND conrelid = '"notas_fiscais_produto"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto" ADD CONSTRAINT "notas_fiscais_produto_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_conta_receber_id_fkey' AND conrelid = '"notas_fiscais_produto"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto" ADD CONSTRAINT "notas_fiscais_produto_conta_receber_id_fkey"
      FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_orcamento_id_fkey' AND conrelid = '"notas_fiscais_produto"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto" ADD CONSTRAINT "notas_fiscais_produto_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_itens_nota_id_fkey' AND conrelid = '"notas_fiscais_produto_itens"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto_itens" ADD CONSTRAINT "notas_fiscais_produto_itens_nota_id_fkey"
      FOREIGN KEY ("nota_id") REFERENCES "notas_fiscais_produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_eventos_nota_id_fkey' AND conrelid = '"notas_fiscais_produto_eventos"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto_eventos" ADD CONSTRAINT "notas_fiscais_produto_eventos_nota_id_fkey"
      FOREIGN KEY ("nota_id") REFERENCES "notas_fiscais_produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir:
-- SELECT table_name, count(*) FROM information_schema.columns WHERE table_name LIKE 'notas_fiscais_produto%' GROUP BY 1;
--   (notas_fiscais_produto 49, notas_fiscais_produto_itens 23, notas_fiscais_produto_eventos 7)
