-- PMOC do zero (Edione, 22/12): o cliente assina os planos de manutenção do contrato por um link só.
--
--   "pmoc_assinaturas": o pedido de assinatura (um link por pedido, por contrato) e, depois de assinado, quem assinou:
--   nome, CPF, desenho da assinatura, data, IP e navegador.
--   "pmoc_assinatura_planos": os planos que aquela assinatura cobre, com a impressão do conteúdo na hora em que foi
--   assinado (para a tela e o documento dizerem quando o plano mudou depois).
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas tabelas novas.
-- Nenhum UPDATE: os planos que já existem ficam sem assinatura no sistema, como antes.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_pmoc_assinatura_cliente.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "pmoc_assinaturas" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "contrato_id" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "criado_por_id" TEXT,
  "enviado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assinado_em" TIMESTAMP(3),
  "nome" TEXT,
  "cpf" TEXT,
  "assinatura" TEXT,
  "ip" TEXT,
  "user_agent" TEXT,
  CONSTRAINT "pmoc_assinaturas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "pmoc_assinaturas_token_key" ON "pmoc_assinaturas"("token");
CREATE INDEX IF NOT EXISTS "pmoc_assinaturas_empresa_id_contrato_id_idx" ON "pmoc_assinaturas"("empresa_id", "contrato_id");

CREATE TABLE IF NOT EXISTS "pmoc_assinatura_planos" (
  "id" TEXT NOT NULL,
  "assinatura_id" TEXT NOT NULL,
  "pmoc_id" TEXT NOT NULL,
  "impressao" TEXT NOT NULL,
  CONSTRAINT "pmoc_assinatura_planos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "pmoc_assinatura_planos_assinatura_id_pmoc_id_key" ON "pmoc_assinatura_planos"("assinatura_id", "pmoc_id");
CREATE INDEX IF NOT EXISTS "pmoc_assinatura_planos_pmoc_id_idx" ON "pmoc_assinatura_planos"("pmoc_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_assinaturas_contrato_id_fkey' AND conrelid = '"pmoc_assinaturas"'::regclass) THEN
    ALTER TABLE "pmoc_assinaturas" ADD CONSTRAINT "pmoc_assinaturas_contrato_id_fkey"
      FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_assinatura_planos_assinatura_id_fkey' AND conrelid = '"pmoc_assinatura_planos"'::regclass) THEN
    ALTER TABLE "pmoc_assinatura_planos" ADD CONSTRAINT "pmoc_assinatura_planos_assinatura_id_fkey"
      FOREIGN KEY ("assinatura_id") REFERENCES "pmoc_assinaturas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_assinatura_planos_pmoc_id_fkey' AND conrelid = '"pmoc_assinatura_planos"'::regclass) THEN
    ALTER TABLE "pmoc_assinatura_planos" ADD CONSTRAINT "pmoc_assinatura_planos_pmoc_id_fkey"
      FOREIGN KEY ("pmoc_id") REFERENCES "pmocs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
