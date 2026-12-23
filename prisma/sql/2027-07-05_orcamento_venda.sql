-- NOVA VENDA NO FORMULÁRIO DO ORÇAMENTO (23/12, comparado com o Conta Azul). Com o tipo Venda avulsa, o formulário passa a
-- ter a data da venda, a classificação, a conta de recebimento, os vencimentos e as observações. Entra em "orcamentos":
--
--   "data_venda"           (DATE, vazio)   data da venda. Preenchida = o registro nasceu como venda. Vira a competência da
--                                          conta a receber.
--   "categoria_id"         (opcional)      categoria financeira da conta a receber. Vazio = como hoje.
--   "centro_custo_id"      (opcional)      centro de custo da conta a receber.
--   "conta_bancaria_id"    (opcional)      conta de recebimento da conta a receber.
--   "parcelas_plano"       (JSONB, vazio)  os vencimentos e valores escolhidos: [{"vencimento":"2027-01-10","valor":500}].
--                                          Vazio = o vencimento de sempre (dia de faturamento do cliente).
--   "observacao_pagamento" (TEXT, vazio)   vai na observação da conta a receber e no documento da venda.
--   "observacao_nota"      (TEXT, vazio)   vai no fim da discriminação da NFS-e e nas informações complementares da NF-e.
--
-- Nenhum orçamento existente muda: todas as colunas nascem vazias, e vazio é exatamente o comportamento de hoje.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se faltarem. Nenhum INSERT, UPDATE ou DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_orcamento_venda.sql

BEGIN;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "data_venda" DATE;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "categoria_id" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "centro_custo_id" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "parcelas_plano" JSONB;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "observacao_pagamento" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "observacao_nota" TEXT;

CREATE INDEX IF NOT EXISTS "orcamentos_categoria_id_idx" ON "orcamentos"("categoria_id");
CREATE INDEX IF NOT EXISTS "orcamentos_centro_custo_id_idx" ON "orcamentos"("centro_custo_id");
CREATE INDEX IF NOT EXISTS "orcamentos_conta_bancaria_id_idx" ON "orcamentos"("conta_bancaria_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_categoria_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_categoria_id_fkey"
      FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_centro_custo_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_centro_custo_id_fkey"
      FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_conta_bancaria_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir (só leitura): as colunas existem e estão vazias em todos os orçamentos de antes
-- SELECT count(*) AS total, count("data_venda") AS vendas, count("parcelas_plano") AS com_plano FROM "orcamentos";
