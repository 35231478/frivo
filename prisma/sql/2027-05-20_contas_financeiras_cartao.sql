-- CONTAS FINANCEIRAS, CARTÃO DE CRÉDITO (docs/fluxo-extrato/proposta.md, Parte 6, PR F9): os campos do passo 2
-- do cartão no Conta Azul. Arquivo separado do tipo e da modalidade, como diz a proposta.
--
-- O que entra (tudo ADITIVO; cinco colunas opcionais em "contas_bancarias"; nenhum UPDATE):
--   1. "cartao_final": os 4 últimos números do cartão (só dígitos, por CHECK);
--   2. "cartao_bandeira": VISA, MASTERCARD, ELO, AMEX, HIPERCARD, DINERS ou OUTRA (texto, por CHECK);
--   3. "conta_pagamento_id": a conta padrão de onde a fatura é paga (outra conta da mesma empresa). RESTRICT: a
--      conta que paga um cartão não se exclui (a tela já diz por quê e oferece inativar);
--   4. "dia_fechamento" e "dia_vencimento": de 1 a 31 (por CHECK).
-- O emissor do cartão é um banco da lista do Banco Central: usa as colunas que já existem ("codigo_banco", "banco").
-- As contas de hoje ficam com tudo vazio. Nada é preenchido sozinho.
--
-- IDEMPOTENTE: IF NOT EXISTS nas colunas e no índice; chave e CHECKs guardados por conrelid. Roda antes do merge,
-- depois de 2027-05-20_contas_financeiras.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-20_contas_financeiras_cartao.sql

BEGIN;

ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_final" VARCHAR(4);
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "cartao_bandeira" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "conta_pagamento_id" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "dia_fechamento" INTEGER;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "dia_vencimento" INTEGER;
CREATE INDEX IF NOT EXISTS "contas_bancarias_conta_pagamento_id_idx" ON "contas_bancarias" ("conta_pagamento_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_conta_pagamento_id_fkey') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_conta_pagamento_id_fkey"
            FOREIGN KEY ("conta_pagamento_id") REFERENCES "contas_bancarias" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_cartao_final_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_cartao_final_check" CHECK ("cartao_final" IS NULL OR "cartao_final" ~ '^[0-9]{4}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_cartao_bandeira_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_cartao_bandeira_check" CHECK ("cartao_bandeira" IS NULL OR "cartao_bandeira" IN
            ('VISA', 'MASTERCARD', 'ELO', 'AMEX', 'HIPERCARD', 'DINERS', 'OUTRA'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_dias_cartao_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_dias_cartao_check" CHECK (
            ("dia_fechamento" IS NULL OR "dia_fechamento" BETWEEN 1 AND 31) AND ("dia_vencimento" IS NULL OR "dia_vencimento" BETWEEN 1 AND 31));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_conta_pagamento_outra_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_conta_pagamento_outra_check" CHECK ("conta_pagamento_id" IS NULL OR "conta_pagamento_id" <> "id");
    END IF;
END $$;

COMMIT;
