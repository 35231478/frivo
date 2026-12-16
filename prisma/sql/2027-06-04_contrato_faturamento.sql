-- CONTRATOS PR2 — FATURAMENTO COMO NO CA (sessão Contratos, 15/12): a classificação e as informações de pagamento do
-- contrato, que as cobranças dele levam para o Contas a Receber, e as observações da cobrança e da nota.
--
--   "contratos"."categoria_id"          (opcional)  categoria financeira das cobranças. Vazio = a categoria padrão
--                                                    "Mensalidade de contrato", como sempre foi.
--   "contratos"."centro_custo_id"       (opcional)  centro de custo das cobranças.
--   "contratos"."conta_bancaria_id"     (opcional)  conta de recebimento das cobranças.
--   "contratos"."forma_pagamento"       ("FormaPagamento", opcional)  forma de pagamento das cobranças.
--   "contratos"."primeiro_vencimento"   (DATE, opcional)  a data da 1ª cobrança (a da competência do início); as demais
--                                                    seguem a regra de vencimento do contrato.
--   "contratos"."observacoes_pagamento" (TEXT, opcional)  vai na observação de cada conta a receber do contrato.
--   "contratos"."observacao_nota"       (TEXT, opcional)  vai no fim da discriminação da NFS-e da medição do contrato.
--
-- CONTRATOS EXISTENTES: todas as colunas nascem vazias. Vazio é exatamente o comportamento de hoje (mesma categoria,
-- mesmo vencimento, nota igual). Nenhuma linha existente muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se faltarem. Nenhum UPDATE, nenhum DELETE, nenhum INSERT.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-04_contrato_faturamento.sql

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "categoria_id" TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "centro_custo_id" TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "forma_pagamento" "FormaPagamento";
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "primeiro_vencimento" DATE;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "observacoes_pagamento" TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "observacao_nota" TEXT;

CREATE INDEX IF NOT EXISTS "contratos_categoria_id_idx" ON "contratos"("categoria_id");
CREATE INDEX IF NOT EXISTS "contratos_centro_custo_id_idx" ON "contratos"("centro_custo_id");
CREATE INDEX IF NOT EXISTS "contratos_conta_bancaria_id_idx" ON "contratos"("conta_bancaria_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contratos_categoria_id_fkey' AND conrelid = '"contratos"'::regclass) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_categoria_id_fkey"
      FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contratos_centro_custo_id_fkey' AND conrelid = '"contratos"'::regclass) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_centro_custo_id_fkey"
      FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contratos_conta_bancaria_id_fkey' AND conrelid = '"contratos"'::regclass) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
