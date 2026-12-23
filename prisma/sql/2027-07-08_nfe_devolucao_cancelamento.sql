-- NF-e de produto: a nota de devolução (entrada, com a nota devolvida) e o cancelamento com a venda junto.
-- SÓ ADITIVO: cinco colunas novas em "notas_fiscais_produto", um índice e uma chave. Nenhum dado existente muda: as
-- notas que já existem ficam como saída, sem nota referenciada e sem efeito de cancelamento. Idempotente.
-- Aplicar ANTES de publicar o PR.
--  - entrada: a nota é de entrada (a devolução de venda); as outras seguem de saída;
--  - nota_referenciada_id e chave_referenciada: a nota que está sendo devolvida;
--  - cancelamento_efeitos: o que a pessoa escolheu cancelar junto com a nota ('VENDA' = a venda com o financeiro);
--  - cancelamento_efeitos_em: quando isso foi aplicado, depois de a SEFAZ confirmar (uma vez só).
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-08_nfe_devolucao_cancelamento.sql
BEGIN;

ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "entrada" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "nota_referenciada_id" TEXT;
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "chave_referenciada" VARCHAR(44);
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_efeitos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "cancelamento_efeitos_em" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_nota_referenciada_id_idx" ON "notas_fiscais_produto"("nota_referenciada_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_nota_referenciada_id_fkey') THEN
    ALTER TABLE "notas_fiscais_produto" ADD CONSTRAINT "notas_fiscais_produto_nota_referenciada_id_fkey"
      FOREIGN KEY ("nota_referenciada_id") REFERENCES "notas_fiscais_produto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
