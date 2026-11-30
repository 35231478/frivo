-- PROJETOS / OBRAS — O-6 (PR A): os aditivos do contrato da obra.
--
--   "projeto_aditivos" (tabela nova): o aditivo — número por obra, data, motivo, tipos (escopo, valor, prazo), situação
--   ("RASCUNHO" | "ENVIADO" | "APROVADO" | "RECUSADO" | "CANCELADO"), o novo prazo e o prazo anterior, o valor, o link
--   público (token único) e a aprovação (pelo cliente no link ou pelo escritório com o documento do cliente, SET NULL).
--   Apagar a obra leva os aditivos (CASCADE).
--   "projeto_aditivo_itens" (tabela nova): as linhas do aditivo — item novo ou acréscimo/supressão de um item da planilha
--   do contrato (SET NULL no item e na etapa). Apagar o aditivo leva as linhas (CASCADE).
--   "projeto_aditivo_eventos" (tabela nova): a trilha do aditivo (CASCADE).
--   "projeto_itens": índice e chave estrangeira na coluna "aditivo_id", que já existe desde a O-2 e está vazia em toda
--   linha (nenhuma tela gravou aditivo até aqui). Apagar o aditivo só solta o item (SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): três tabelas novas, índices e
-- chaves estrangeiras com os nomes que o Prisma gera. Nenhuma coluna nova em tabela existente. Nenhuma linha existente é
-- alterada; nenhum perfil e nenhuma configuração são tocados. Não cria enum. Não usa `prisma migrate`.
--
-- Conferência antes (deve dar 0; se não der, a chave de "projeto_itens" recusa e a transação inteira volta):
--   SELECT count(*) FROM "projeto_itens" WHERE "aditivo_id" IS NOT NULL;
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql e 2027-03-14_projetos_o2_planilhas.sql.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-25_projetos_o6_aditivos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "projeto_aditivos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "data" DATE NOT NULL,
    "motivo" TEXT NOT NULL,
    "tipos" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'RASCUNHO',
    "prazo_novo" DATE,
    "prazo_anterior" DATE,
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "observacao" TEXT,
    "token_publico" TEXT NOT NULL,
    "enviado_em" TIMESTAMP(3),
    "aprovado_em" TIMESTAMP(3),
    "aprovacao_origem" TEXT,
    "aprovado_por_nome" TEXT,
    "aprovado_por_documento" TEXT,
    "assinatura_url" TEXT,
    "aprovacao_documento_id" TEXT,
    "recusado_em" TIMESTAMP(3),
    "recusa_motivo" TEXT,
    "cancelado_em" TIMESTAMP(3),
    "cancelamento_motivo" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_aditivos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_aditivo_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "aditivo_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "item_id" TEXT,
    "capitulo" TEXT,
    "codigo" TEXT,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade_anterior" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "quantidade" DECIMAL(14,4) NOT NULL,
    "valor_unitario" DECIMAL(14,4) NOT NULL,
    "custo_unitario" DECIMAL(14,4),
    "etapa_id" TEXT,
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "projeto_aditivo_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_aditivo_eventos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "aditivo_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "usuario_nome" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "detalhes" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projeto_aditivo_eventos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_aditivos_token_publico_key" ON "projeto_aditivos"("token_publico");
CREATE INDEX IF NOT EXISTS "projeto_aditivos_empresa_id_situacao_idx" ON "projeto_aditivos"("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "projeto_aditivos_aprovacao_documento_id_idx" ON "projeto_aditivos"("aprovacao_documento_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_aditivos_projeto_id_numero_key" ON "projeto_aditivos"("projeto_id", "numero");
CREATE INDEX IF NOT EXISTS "projeto_aditivo_itens_aditivo_id_ordem_idx" ON "projeto_aditivo_itens"("aditivo_id", "ordem");
CREATE INDEX IF NOT EXISTS "projeto_aditivo_itens_item_id_idx" ON "projeto_aditivo_itens"("item_id");
CREATE INDEX IF NOT EXISTS "projeto_aditivo_itens_etapa_id_idx" ON "projeto_aditivo_itens"("etapa_id");
CREATE INDEX IF NOT EXISTS "projeto_aditivo_eventos_aditivo_id_criado_em_idx" ON "projeto_aditivo_eventos"("aditivo_id", "criado_em");
CREATE INDEX IF NOT EXISTS "projeto_itens_aditivo_id_idx" ON "projeto_itens"("aditivo_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivos_projeto_id_fkey' AND conrelid = to_regclass('"projeto_aditivos"')) THEN
    ALTER TABLE "projeto_aditivos" ADD CONSTRAINT "projeto_aditivos_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivos_aprovacao_documento_id_fkey' AND conrelid = to_regclass('"projeto_aditivos"')) THEN
    ALTER TABLE "projeto_aditivos" ADD CONSTRAINT "projeto_aditivos_aprovacao_documento_id_fkey"
      FOREIGN KEY ("aprovacao_documento_id") REFERENCES "projeto_documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivo_itens_aditivo_id_fkey' AND conrelid = to_regclass('"projeto_aditivo_itens"')) THEN
    ALTER TABLE "projeto_aditivo_itens" ADD CONSTRAINT "projeto_aditivo_itens_aditivo_id_fkey"
      FOREIGN KEY ("aditivo_id") REFERENCES "projeto_aditivos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivo_itens_item_id_fkey' AND conrelid = to_regclass('"projeto_aditivo_itens"')) THEN
    ALTER TABLE "projeto_aditivo_itens" ADD CONSTRAINT "projeto_aditivo_itens_item_id_fkey"
      FOREIGN KEY ("item_id") REFERENCES "projeto_itens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivo_itens_etapa_id_fkey' AND conrelid = to_regclass('"projeto_aditivo_itens"')) THEN
    ALTER TABLE "projeto_aditivo_itens" ADD CONSTRAINT "projeto_aditivo_itens_etapa_id_fkey"
      FOREIGN KEY ("etapa_id") REFERENCES "projeto_etapas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_aditivo_eventos_aditivo_id_fkey' AND conrelid = to_regclass('"projeto_aditivo_eventos"')) THEN
    ALTER TABLE "projeto_aditivo_eventos" ADD CONSTRAINT "projeto_aditivo_eventos_aditivo_id_fkey"
      FOREIGN KEY ("aditivo_id") REFERENCES "projeto_aditivos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_aditivo_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_aditivo_id_fkey"
      FOREIGN KEY ("aditivo_id") REFERENCES "projeto_aditivos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
