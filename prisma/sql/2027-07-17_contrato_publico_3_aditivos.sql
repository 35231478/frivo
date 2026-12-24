-- Contrato com órgão público ou Sistema S, bloco 3: os termos aditivos e as apostilas.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): uma tabela nova, índices e chaves guardadas por duplicate_object.
-- Nenhuma tabela nem linha existente muda. O valor e o prazo do contrato seguem mudando pelo Editar, Renovar e Reajustes;
-- aqui fica o termo, com o antes e o depois. APLICAR ANTES do deploy. Não depende dos outros blocos.

BEGIN;

CREATE TABLE IF NOT EXISTS "contrato_aditivos" (
  "id"                TEXT          NOT NULL,
  "empresa_id"        TEXT          NOT NULL,
  "contrato_id"       TEXT          NOT NULL,
  "numero"            TEXT          NOT NULL,  -- "1º Termo Aditivo"
  "tipo"              TEXT          NOT NULL,  -- PRAZO | ACRESCIMO | SUPRESSAO | PRAZO_E_VALOR | APOSTILA
  "assinado_em"       DATE,
  "vale_desde"        DATE          NOT NULL,
  "data_fim_anterior" DATE,
  "data_fim_nova"     DATE,
  "valor_anterior"    DECIMAL(14,2),           -- por cobrança, como em contratos.valor_mensal
  "valor_novo"        DECIMAL(14,2),
  "equipamentos"      JSONB,                   -- [{equipamentoId, nome, movimento: ENTROU | SAIU}]
  "motivo"            TEXT,
  "arquivo_nome"      TEXT,
  "arquivo_tipo"      TEXT,
  "arquivo_tamanho"   INTEGER,
  "conteudo"          TEXT          NOT NULL DEFAULT '',
  "chave_arquivo"     TEXT,
  "sha256"            TEXT,
  "arquivo_pendente"  BOOLEAN       NOT NULL DEFAULT false,
  "criado_por_id"     TEXT,
  "criado_em"         TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contrato_aditivos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "contrato_aditivos_contrato_id_vale_desde_idx" ON "contrato_aditivos" ("contrato_id", "vale_desde");
CREATE INDEX IF NOT EXISTS "contrato_aditivos_empresa_id_idx" ON "contrato_aditivos" ("empresa_id");
DO $$ BEGIN
  ALTER TABLE "contrato_aditivos" ADD CONSTRAINT "contrato_aditivos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "contrato_aditivos" ADD CONSTRAINT "contrato_aditivos_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;

-- Conferência (só leitura): 22 colunas
-- SELECT count(*) FROM information_schema.columns WHERE table_name = 'contrato_aditivos';
