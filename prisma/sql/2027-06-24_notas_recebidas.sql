-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NOTAS RECEBIDAS (21/12, paridade com o Conta Azul) — PR1: a base e a busca das NFS-e recebidas
--
-- As notas emitidas CONTRA o CNPJ da empresa, trazidas pela busca automática do PlugNotas: as NFS-e do
-- Ambiente de Dados Nacional (ADN) e, no PR3, as NF-e destinadas da SEFAZ. Uma linha por nota, com a
-- chave de acesso ÚNICA por empresa: a mesma nota nunca entra duas vezes (a busca diária, o botão
-- "Atualizar lista" e duas buscas ao mesmo tempo batem na mesma chave).
--
-- 1) notas_recebidas: a nota (quem emitiu, número, valor, situação) e o XML como veio. As colunas do
--    vínculo (fornecedor, conta a pagar, nota de compra) já vão aqui para o PR2 e o PR3 não pedirem SQL
--    de novo; ficam vazias até lá.
-- 2) empresa_fiscal: se a busca está ligada, quando foi a última busca e o último erro (sem segredos).
--
-- Aditivo e idempotente: uma tabela nova e colunas novas, opcionais ou com padrão. Nenhum UPDATE, nenhum
-- DELETE, nenhum enum novo (tipo e situações são texto com CHECK). Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_notas_recebidas.sql
--
-- Para desfazer: DROP TABLE "notas_recebidas"; e ALTER TABLE "empresa_fiscal" DROP COLUMN das 5 colunas "recebidas_*".
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

-- 1) A nota recebida
CREATE TABLE IF NOT EXISTS "notas_recebidas" (
  "id"               TEXT NOT NULL,
  "empresa_id"       TEXT NOT NULL,
  "tipo"             TEXT NOT NULL,
  "chave"            VARCHAR(50) NOT NULL,
  "plugnotas_id"     TEXT,
  "ambiente"         TEXT NOT NULL,
  "emitente_cnpj"    VARCHAR(14) NOT NULL,
  "emitente_nome"    TEXT NOT NULL,
  "numero"           TEXT NOT NULL,
  "serie"            TEXT,
  "data_emissao"     TIMESTAMP(3) NOT NULL,
  "competencia"      DATE,
  "valor"            DECIMAL(12,2) NOT NULL,
  "valor_liquido"    DECIMAL(12,2),
  "descricao"        TEXT,
  "situacao_fiscal"  TEXT NOT NULL DEFAULT 'AUTORIZADA',
  "situacao"         TEXT NOT NULL DEFAULT 'A_INFORMAR',
  "xml"              TEXT,
  "xml_completo"     BOOLEAN NOT NULL DEFAULT true,
  "fornecedor_id"    TEXT,
  "conta_pagar_id"   TEXT,
  "nota_compra_id"   TEXT,
  "recebida_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notas_recebidas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notas_recebidas_empresa_id_chave_key" ON "notas_recebidas"("empresa_id", "chave");
CREATE INDEX IF NOT EXISTS "notas_recebidas_empresa_id_tipo_data_emissao_idx" ON "notas_recebidas"("empresa_id", "tipo", "data_emissao");
CREATE INDEX IF NOT EXISTS "notas_recebidas_empresa_id_plugnotas_id_idx" ON "notas_recebidas"("empresa_id", "plugnotas_id");
CREATE INDEX IF NOT EXISTS "notas_recebidas_fornecedor_id_idx" ON "notas_recebidas"("fornecedor_id");
CREATE INDEX IF NOT EXISTS "notas_recebidas_conta_pagar_id_idx" ON "notas_recebidas"("conta_pagar_id");
CREATE INDEX IF NOT EXISTS "notas_recebidas_nota_compra_id_idx" ON "notas_recebidas"("nota_compra_id");

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('notas_recebidas_empresa_id_fkey', 'FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('notas_recebidas_fornecedor_id_fkey', 'FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('notas_recebidas_conta_pagar_id_fkey', 'FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('notas_recebidas_nota_compra_id_fkey', 'FOREIGN KEY ("nota_compra_id") REFERENCES "notas_compra"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('notas_recebidas_tipo_check', 'CHECK ("tipo" IN (''NFSE'', ''NFE''))'),
    ('notas_recebidas_ambiente_check', 'CHECK ("ambiente" IN (''HOMOLOGACAO'', ''PRODUCAO''))'),
    ('notas_recebidas_situacao_fiscal_check', 'CHECK ("situacao_fiscal" IN (''AUTORIZADA'', ''CANCELADA''))'),
    ('notas_recebidas_situacao_check', 'CHECK ("situacao" IN (''A_INFORMAR'', ''IMPORTADA'', ''VINCULADA''))')
  ) AS t(nome, def)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = c.nome AND conrelid = '"notas_recebidas"'::regclass) THEN
      EXECUTE format('ALTER TABLE "notas_recebidas" ADD CONSTRAINT %I %s', c.nome, c.def);
    END IF;
  END LOOP;
END $$;

-- 2) A busca da empresa
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_ativa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_ativada_em" TIMESTAMP(3);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_busca_em" TIMESTAMP(3);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_erro" TEXT;
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_erro_em" TIMESTAMP(3);

COMMIT;

-- Conferir:
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'notas_recebidas' ORDER BY ordinal_position;
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'empresa_fiscal' AND column_name LIKE 'recebidas_%';
