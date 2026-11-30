-- PROJETOS / OBRAS — O-5 (PR C): a entrega da obra.
--
--   "equipamentos" (1 coluna nova): "projeto_id" — a obra que instalou o equipamento (cadastro em lote na entrega, ou o
--   equipamento cadastrado em campo ligado a ela). Opcional; apagar a obra deixa o equipamento sem obra (SET NULL).
--   "projetos" (1 coluna nova): "garantia_meses" — a garantia da obra, em meses, contada da entrega. Opcional.
--   "projeto_pendencias" (tabela nova): as pendências da obra (punch list): descrição, responsável, prazo, situação
--   ("ABERTA" | "RESOLVIDA" | "JUSTIFICADA") e a justificativa. Apagar a obra leva as pendências (CASCADE).
--   "projeto_termos_entrega" (tabela nova): o termo de entrega, um por obra: o link público (token único), a assinatura
--   do cliente (nome, documento, imagem, IP) ou o documento assinado anexado pelo escritório (SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas colunas opcionais, duas
-- tabelas novas, índices e chaves estrangeiras com os nomes que o Prisma gera. O equipamento e a obra que já existem
-- ficam sem obra e sem garantia da obra: nada muda neles. Nenhuma linha existente é alterada; nenhum perfil é tocado.
-- Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (as tabelas "projetos" e "projeto_documentos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-24_projetos_o5_entrega.sql

BEGIN;

ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "projeto_id" TEXT;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "garantia_meses" INTEGER;

CREATE TABLE IF NOT EXISTS "projeto_pendencias" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "responsavel_id" TEXT,
    "prazo" DATE,
    "situacao" TEXT NOT NULL DEFAULT 'ABERTA',
    "justificativa" TEXT,
    "resolvida_por_nome" TEXT,
    "resolvida_em" TIMESTAMP(3),
    "criado_por_nome" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_pendencias_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_termos_entrega" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'PENDENTE',
    "assinado_em" TIMESTAMP(3),
    "nome" TEXT,
    "documento" TEXT,
    "assinatura_url" TEXT,
    "ip" TEXT,
    "documento_id" TEXT,
    "enviado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_termos_entrega_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "equipamentos_projeto_id_idx" ON "equipamentos"("projeto_id");
CREATE INDEX IF NOT EXISTS "projeto_pendencias_projeto_id_idx" ON "projeto_pendencias"("projeto_id");
CREATE INDEX IF NOT EXISTS "projeto_pendencias_empresa_id_idx" ON "projeto_pendencias"("empresa_id");
CREATE INDEX IF NOT EXISTS "projeto_pendencias_responsavel_id_idx" ON "projeto_pendencias"("responsavel_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_termos_entrega_projeto_id_key" ON "projeto_termos_entrega"("projeto_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_termos_entrega_token_key" ON "projeto_termos_entrega"("token");
CREATE INDEX IF NOT EXISTS "projeto_termos_entrega_empresa_id_idx" ON "projeto_termos_entrega"("empresa_id");
CREATE INDEX IF NOT EXISTS "projeto_termos_entrega_documento_id_idx" ON "projeto_termos_entrega"("documento_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamentos_projeto_id_fkey' AND conrelid = to_regclass('"equipamentos"')) THEN
    ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_pendencias_projeto_id_fkey' AND conrelid = to_regclass('"projeto_pendencias"')) THEN
    ALTER TABLE "projeto_pendencias" ADD CONSTRAINT "projeto_pendencias_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_pendencias_responsavel_id_fkey' AND conrelid = to_regclass('"projeto_pendencias"')) THEN
    ALTER TABLE "projeto_pendencias" ADD CONSTRAINT "projeto_pendencias_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_termos_entrega_projeto_id_fkey' AND conrelid = to_regclass('"projeto_termos_entrega"')) THEN
    ALTER TABLE "projeto_termos_entrega" ADD CONSTRAINT "projeto_termos_entrega_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_termos_entrega_documento_id_fkey' AND conrelid = to_regclass('"projeto_termos_entrega"')) THEN
    ALTER TABLE "projeto_termos_entrega" ADD CONSTRAINT "projeto_termos_entrega_documento_id_fkey"
      FOREIGN KEY ("documento_id") REFERENCES "projeto_documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
