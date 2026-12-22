-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NF-e DE PRODUTO, PR4 (22/12) — cancelamento com justificativa e carta de correção (só o sandbox, nesta fase)
--
-- notas_fiscais_produto: 7 colunas novas, todas opcionais, para o pedido de cancelamento (situação, justificativa,
--   quando foi pedido, protocolo, motivo da recusa, quando foi cancelada e por quem). Nenhuma coluna que já existe muda.
-- notas_fiscais_produto_cces: tabela nova, as cartas de correção de cada nota (sequência, texto, situação, protocolo,
--   motivo da recusa).
--
-- Depende do SQL do PR3 (2027-06-28_nfe_notas_produto.sql). Aditivo e idempotente: rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_nfe_cancelamento_cce.sql
--
-- Para desfazer:
--   DROP TABLE "notas_fiscais_produto_cces";
--   ALTER TABLE "notas_fiscais_produto" DROP COLUMN "cancelamento_status", DROP COLUMN "cancelamento_justificativa",
--     DROP COLUMN "cancelamento_pedido_em", DROP COLUMN "cancelamento_protocolo", DROP COLUMN "cancelamento_motivo",
--     DROP COLUMN "cancelada_em", DROP COLUMN "cancelada_por_id";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_status" TEXT;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_justificativa" TEXT;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_pedido_em" TIMESTAMP(3);
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_protocolo" TEXT;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_motivo" TEXT;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelada_em" TIMESTAMP(3);
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelada_por_id" TEXT;

CREATE TABLE IF NOT EXISTS "notas_fiscais_produto_cces" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nota_id" TEXT NOT NULL,
    "sequencia" INTEGER NOT NULL,
    "correcao" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "protocolo" TEXT,
    "motivo" TEXT,
    "registrada_em" TIMESTAMP(3),
    "usuario_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notas_fiscais_produto_cces_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "notas_fiscais_produto_cces_nota_id_sequencia_key" ON "notas_fiscais_produto_cces"("nota_id", "sequencia");
CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_cces_empresa_id_idx" ON "notas_fiscais_produto_cces"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_cces_nota_id_fkey' AND conrelid = '"notas_fiscais_produto_cces"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto_cces" ADD CONSTRAINT "notas_fiscais_produto_cces_nota_id_fkey"
      FOREIGN KEY ("nota_id") REFERENCES "notas_fiscais_produto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Conferir: 56 colunas em notas_fiscais_produto (49 + 7) e 12 em notas_fiscais_produto_cces
--   SELECT table_name, count(*) FROM information_schema.columns
--    WHERE table_name IN ('notas_fiscais_produto', 'notas_fiscais_produto_cces') GROUP BY table_name;

COMMIT;
