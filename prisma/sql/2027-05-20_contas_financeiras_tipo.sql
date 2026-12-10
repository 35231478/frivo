-- F9, CONTAS FINANCEIRAS (docs/fluxo-extrato/proposta.md, Parte 6): o tipo da conta e os dados do cartão de crédito.
-- Roda antes do merge do PR do F9.
--
-- O que entra (tudo ADITIVO; nada é removido, alterado nem preenchido):
--   em "contas_bancarias", colunas novas e vazias:
--     "tipo"          CORRENTE | CAIXINHA | CARTAO_CREDITO | INVESTIMENTO | POUPANCA | RECEBIMENTO |
--                     APLICACAO_AUTOMATICA | OUTRAS. Vazia nas contas antigas: a lista mostra a célula vazia até
--                     alguém editar a conta; nada é gravado sozinho.
--     "modalidade"    PJ | PF (conta corrente).
--     "cartao_final", "cartao_bandeira", "cartao_emissor", "cartao_conta_pagamento_id",
--     "cartao_dia_fechamento", "cartao_dia_vencimento" (cartão de crédito).
--   A conta de pagamento do cartão aponta para outra conta da mesma tabela (ON DELETE SET NULL).
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS; a chave estrangeira e os CHECK só são criados quando ainda não existem NESTA
-- TABELA (guarda por conrelid).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-20_contas_financeiras_tipo.sql

BEGIN;

ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "modalidade" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_final" VARCHAR(4);
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_bandeira" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_emissor" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_conta_pagamento_id" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_dia_fechamento" INTEGER;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_dia_vencimento" INTEGER;

CREATE INDEX IF NOT EXISTS "contas_bancarias_cartao_conta_pagamento_id_idx" ON "contas_bancarias" ("cartao_conta_pagamento_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conname = 'contas_bancarias_cartao_conta_pagamento_id_fkey' AND conrelid = '"contas_bancarias"'::regclass) THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_cartao_conta_pagamento_id_fkey"
            FOREIGN KEY ("cartao_conta_pagamento_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conname = 'contas_bancarias_tipo_check' AND conrelid = '"contas_bancarias"'::regclass) THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_tipo_check" CHECK ("tipo" IS NULL OR "tipo" IN
            ('CORRENTE', 'CAIXINHA', 'CARTAO_CREDITO', 'INVESTIMENTO', 'POUPANCA', 'RECEBIMENTO', 'APLICACAO_AUTOMATICA', 'OUTRAS'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conname = 'contas_bancarias_cartao_dias_check' AND conrelid = '"contas_bancarias"'::regclass) THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_cartao_dias_check" CHECK (
            ("cartao_dia_fechamento" IS NULL OR "cartao_dia_fechamento" BETWEEN 1 AND 31)
            AND ("cartao_dia_vencimento" IS NULL OR "cartao_dia_vencimento" BETWEEN 1 AND 31));
    END IF;
END $$;

COMMIT;
