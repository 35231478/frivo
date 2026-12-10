-- RASCUNHO (fase 1, docs/fluxo-extrato/proposta.md, Parte 6). Não rodar daqui: no PR F9 vira
-- prisma/sql/AAAA-MM-DD_contas_financeiras.sql e roda antes do merge.
--
-- CONTAS FINANCEIRAS: o tipo de conta e a modalidade do cadastro do Conta Azul.
--
-- O que entra (tudo ADITIVO; duas colunas opcionais em "contas_bancarias"; nenhum UPDATE):
--   1. "tipo": um dos oito tipos do passo 1 do cadastro, em texto, sem enum, conferido por CHECK:
--        CORRENTE (Conta corrente), CAIXINHA (Conta Caixinha), CARTAO_CREDITO (Cartão de crédito),
--        INVESTIMENTO, POUPANCA (Conta poupança), RECEBIMENTO (Conta recebimento),
--        APLICACAO_AUTOMATICA (Aplicação automática), OUTRAS (Outras contas).
--   2. "modalidade": PJ (Conta empresarial) ou PF (Conta pessoal), do passo 2.
-- As contas de hoje ficam com as duas vazias: a lista mostra a célula vazia e quem editar a conta escolhe.
-- Nada é preenchido sozinho.
--
-- IDEMPOTENTE: IF NOT EXISTS nas colunas; cada CHECK só é criado quando ainda não existe NESTA TABELA (guarda
-- por conrelid, como em 2027-01-04_contas_pagar_recorrentes.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/AAAA-MM-DD_contas_financeiras.sql

BEGIN;

ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "modalidade" TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_tipo_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_tipo_check" CHECK ("tipo" IS NULL OR "tipo" IN
            ('CORRENTE', 'CAIXINHA', 'CARTAO_CREDITO', 'INVESTIMENTO', 'POUPANCA', 'RECEBIMENTO', 'APLICACAO_AUTOMATICA', 'OUTRAS'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_bancarias"') AND conname = 'contas_bancarias_modalidade_check') THEN
        ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_modalidade_check" CHECK ("modalidade" IS NULL OR "modalidade" IN ('PJ', 'PF'));
    END IF;
END $$;

COMMIT;
