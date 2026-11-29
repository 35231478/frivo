-- PROJETOS / OBRAS — O-4 (PR B): as medições da obra (o boletim de medição).
--
--   1. "projetos" (3 colunas opcionais e 1 com padrão): a periodicidade da medição ("medicao_periodicidade": MENSAL,
--      QUINZENAL ou ETAPA; vazio = mensal), os dias para o vencimento depois da aprovação ("medicao_dias_vencimento"),
--      a retenção contratual em % ("retencao_percentual"; vazio = desligada) e se a aprovação pelo link pede assinatura
--      ("medicao_assinatura", padrão false).
--   2. "projeto_medicoes" (tabela nova): a medição — número por obra, período, situação (RASCUNHO, ENVIADA, APROVADA,
--      FATURADA, RECEBIDA, CANCELADA), base (PLANILHA ou ETAPAS), valores (bruto, desconto da entrada, retenção,
--      líquido), o token do link público, a aprovação (pelo link ou pelo escritório, com o documento do cliente), a
--      recusa e o cancelamento com o motivo.
--   3. "projeto_medicao_itens" (tabela nova): as linhas da medição — a fotografia do item da planilha do contrato (ou da
--      etapa) e a quantidade do período.
--   4. "projeto_medicao_eventos" (tabela nova): a trilha de cada medição.
--      O dinheiro da medição vira conta a receber do sistema (PR C): não há um segundo financeiro. A medição de
--      Serviços ("medicoes") não muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): colunas novas opcionais (a única
-- com NOT NULL tem padrão: "medicao_assinatura" = false), três tabelas novas, índices e chaves estrangeiras com os nomes
-- que o Prisma gera. Nada existente é removido nem alterado; nenhuma linha muda além do padrão da coluna nova; nenhum
-- perfil é tocado. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (projetos, projeto_etapas, projeto_documentos) e de
-- prisma/sql/2027-03-14_projetos_o2_planilhas.sql (projeto_itens), já em produção.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-17_projetos_o4_medicoes.sql

BEGIN;

ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "medicao_periodicidade" TEXT;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "medicao_dias_vencimento" INTEGER;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "retencao_percentual" DECIMAL(5,2);
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "medicao_assinatura" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "projeto_medicoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "periodo_inicio" DATE NOT NULL,
    "periodo_fim" DATE NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'RASCUNHO',
    "base" TEXT NOT NULL,
    "valor_bruto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "desconto_entrada" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "retencao_percentual" DECIMAL(5,2),
    "retencao_valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_liquido" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "observacao" TEXT,
    "token_publico" TEXT NOT NULL,
    "enviada_em" TIMESTAMP(3),
    "aprovada_em" TIMESTAMP(3),
    "aprovacao_origem" TEXT,
    "aprovado_por_nome" TEXT,
    "aprovado_por_documento" TEXT,
    "assinatura_url" TEXT,
    "aprovacao_documento_id" TEXT,
    "recusada_em" TIMESTAMP(3),
    "recusa_motivo" TEXT,
    "cancelada_em" TIMESTAMP(3),
    "cancelamento_motivo" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_medicoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_medicao_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "medicao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "item_id" TEXT,
    "etapa_id" TEXT,
    "capitulo" TEXT,
    "codigo" TEXT,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade_contratada" DECIMAL(14,4) NOT NULL,
    "valor_unitario" DECIMAL(14,4) NOT NULL,
    "quantidade_anterior" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "quantidade_periodo" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "valor_periodo" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "projeto_medicao_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_medicao_eventos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "medicao_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "usuario_nome" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "detalhes" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projeto_medicao_eventos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_medicoes_token_publico_key" ON "projeto_medicoes"("token_publico");

CREATE INDEX IF NOT EXISTS "projeto_medicoes_empresa_id_situacao_idx" ON "projeto_medicoes"("empresa_id", "situacao");

CREATE INDEX IF NOT EXISTS "projeto_medicoes_aprovacao_documento_id_idx" ON "projeto_medicoes"("aprovacao_documento_id");

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_medicoes_projeto_id_numero_key" ON "projeto_medicoes"("projeto_id", "numero");

CREATE INDEX IF NOT EXISTS "projeto_medicao_itens_medicao_id_ordem_idx" ON "projeto_medicao_itens"("medicao_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_medicao_itens_item_id_idx" ON "projeto_medicao_itens"("item_id");

CREATE INDEX IF NOT EXISTS "projeto_medicao_itens_etapa_id_idx" ON "projeto_medicao_itens"("etapa_id");

CREATE INDEX IF NOT EXISTS "projeto_medicao_eventos_medicao_id_criado_em_idx" ON "projeto_medicao_eventos"("medicao_id", "criado_em");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicoes_projeto_id_fkey' AND conrelid = to_regclass('"projeto_medicoes"')) THEN
    ALTER TABLE "projeto_medicoes" ADD CONSTRAINT "projeto_medicoes_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicoes_aprovacao_documento_id_fkey' AND conrelid = to_regclass('"projeto_medicoes"')) THEN
    ALTER TABLE "projeto_medicoes" ADD CONSTRAINT "projeto_medicoes_aprovacao_documento_id_fkey"
      FOREIGN KEY ("aprovacao_documento_id") REFERENCES "projeto_documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicao_itens_medicao_id_fkey' AND conrelid = to_regclass('"projeto_medicao_itens"')) THEN
    ALTER TABLE "projeto_medicao_itens" ADD CONSTRAINT "projeto_medicao_itens_medicao_id_fkey"
      FOREIGN KEY ("medicao_id") REFERENCES "projeto_medicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicao_itens_item_id_fkey' AND conrelid = to_regclass('"projeto_medicao_itens"')) THEN
    ALTER TABLE "projeto_medicao_itens" ADD CONSTRAINT "projeto_medicao_itens_item_id_fkey"
      FOREIGN KEY ("item_id") REFERENCES "projeto_itens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicao_itens_etapa_id_fkey' AND conrelid = to_regclass('"projeto_medicao_itens"')) THEN
    ALTER TABLE "projeto_medicao_itens" ADD CONSTRAINT "projeto_medicao_itens_etapa_id_fkey"
      FOREIGN KEY ("etapa_id") REFERENCES "projeto_etapas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_medicao_eventos_medicao_id_fkey' AND conrelid = to_regclass('"projeto_medicao_eventos"')) THEN
    ALTER TABLE "projeto_medicao_eventos" ADD CONSTRAINT "projeto_medicao_eventos_medicao_id_fkey"
      FOREIGN KEY ("medicao_id") REFERENCES "projeto_medicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
