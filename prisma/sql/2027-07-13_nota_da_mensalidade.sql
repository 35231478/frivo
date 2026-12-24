-- Nota fiscal da mensalidade do Frivo, automática pelo Asaas (Admin › Assinaturas › Nota fiscal).
-- Só aditivo e idempotente: 3 tabelas novas. Nenhuma tabela nem dado existente muda.
--  - notas_frivo_config: a configuração do dono, uma linha só (id = 1). Nasce sem linha: desligada e com tudo em branco.
--    Nenhum valor fiscal vem preenchido;
--  - notas_frivo: a nota de cada fatura (uma linha por fatura), como o Asaas informa;
--  - notas_frivo_assinaturas: em quais assinaturas do Asaas a emissão automática já está configurada.
BEGIN;
CREATE TABLE IF NOT EXISTS "notas_frivo_config" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "ligada" BOOLEAN NOT NULL DEFAULT false,
  "ligada_em" TIMESTAMP(3),
  "servico_nome" TEXT,
  "servico_id" TEXT,
  "servico_codigo" TEXT,
  "codigo_nacional" TEXT,
  "regime" VARCHAR(20),
  "aliquota_iss" DECIMAL(7,4),
  "iss_retido" BOOLEAN,
  "retencao_pis" DECIMAL(7,4),
  "retencao_cofins" DECIMAL(7,4),
  "retencao_csll" DECIMAL(7,4),
  "retencao_inss" DECIMAL(7,4),
  "retencao_ir" DECIMAL(7,4),
  "pis_cofins_situacao" TEXT,
  "operacao_pis" DECIMAL(7,4),
  "operacao_cofins" DECIMAL(7,4),
  "codigo_nbs" TEXT,
  "ibs_cbs_situacao" TEXT,
  "ibs_cbs_classificacao" TEXT,
  "indicador_operacao" TEXT,
  "observacoes" TEXT,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  "atualizado_por" TEXT,
  CONSTRAINT "notas_frivo_config_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "notas_frivo" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "cobranca_id" TEXT NOT NULL,
  "asaas_nota_id" TEXT,
  "situacao" VARCHAR(30) NOT NULL,
  "numero" TEXT,
  "pdf_url" TEXT,
  "xml_url" TEXT,
  "motivo" TEXT,
  "emitida_em" TIMESTAMP(3),
  "tentativas" INTEGER NOT NULL DEFAULT 0,
  "tentando_em" TIMESTAMP(3),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "notas_frivo_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notas_frivo_cobranca_id_fkey" FOREIGN KEY ("cobranca_id") REFERENCES "cobrancas_frivo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "notas_frivo_assinaturas" (
  "asaas_assinatura_id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "versao" TEXT,
  "erro" TEXT,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "notas_frivo_assinaturas_pkey" PRIMARY KEY ("asaas_assinatura_id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notas_frivo_cobranca_id_key" ON "notas_frivo"("cobranca_id");
CREATE UNIQUE INDEX IF NOT EXISTS "notas_frivo_asaas_nota_id_key" ON "notas_frivo"("asaas_nota_id");
CREATE INDEX IF NOT EXISTS "notas_frivo_empresa_id_idx" ON "notas_frivo"("empresa_id");
CREATE INDEX IF NOT EXISTS "notas_frivo_situacao_idx" ON "notas_frivo"("situacao");
COMMIT;
