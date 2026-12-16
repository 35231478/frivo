-- REPETIR LANÇAMENTO, PR 4 (docs/contas-receber/proposta.md, Parte 1, seções 1.3 e 1.4): a receita que se repete,
-- SEMPRE com fim (resposta 1 do Edione: de 2 a 120 ocorrências; o banco aceita de 1 a 120).
--
--   "contas_receber_recorrencias" (nova)   a REGRA: cliente, descrição, valor de CADA ocorrência (não multiplica),
--                                          categoria, centro de custo, conta de recebimento, forma de pagamento,
--                                          código de referência, observação, o rateio em % (JSONB), a frequência
--                                          (a cada "passo" "frequencia": DIA, SEMANA, MES ou ANO), o dia ("Cobrar
--                                          sempre no"), o ajuste de fim de semana, o 1º vencimento, a competência
--                                          inicial e o número de ocorrências (NOT NULL, CHECK de 1 a 120).
--   "contas_receber"                       duas colunas opcionais: "recorrencia_id" (a regra que gerou a conta; FK
--                                          SET NULL) e "recorrencia_numero" (o "5" do "5/12"; o total é o número
--                                          de ocorrências da regra).
--   índice ÚNICO ("recorrencia_id", "recorrencia_numero")   a trava contra conta em dobro. As contas de hoje ficam
--                                          com as duas colunas vazias e o índice não as alcança (no Postgres, NULL
--                                          não conflita com NULL).
--
--   FKs da regra: empresa em CASCADE; cliente em RESTRICT (como a conta); categoria, centro de custo e conta bancária
--   em SET NULL (a regra fica sem o vínculo; as contas geradas guardam o delas).
--
-- As ocorrências nascem todas de uma vez, na mesma transação da regra (lib/financeiro/recorrencia-receber-server.ts):
-- não há cron nem horizonte. Cada ocorrência é uma conta a receber inteira e independente.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS, ADD COLUMN IF NOT EXISTS e
-- restrições guardadas por conrelid. Nenhum INSERT, nenhum UPDATE: a tabela nasce vazia e nenhuma conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-21_contas_receber_recorrencias.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "contas_receber_recorrencias" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "categoria_id" TEXT,
    "centro_custo_id" TEXT,
    "conta_bancaria_id" TEXT,
    "forma_pagamento" "FormaPagamento",
    "codigo_referencia" VARCHAR(60),
    "observacao" TEXT,
    "rateio" JSONB,
    "frequencia" TEXT NOT NULL DEFAULT 'MES',
    "passo" INTEGER NOT NULL DEFAULT 1,
    "dia_vencimento" INTEGER NOT NULL,
    "ajuste_dia_nao_util" TEXT NOT NULL DEFAULT 'MANTER',
    "primeiro_vencimento" DATE NOT NULL,
    "competencia_inicial" DATE NOT NULL,
    "ocorrencias" INTEGER NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contas_receber_recorrencias_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "contas_receber_recorrencias_empresa_id_idx"
    ON "contas_receber_recorrencias" ("empresa_id");
CREATE INDEX IF NOT EXISTS "contas_receber_recorrencias_cliente_id_idx"
    ON "contas_receber_recorrencias" ("cliente_id");

-- A ocorrência na conta a receber (as duas opcionais; as contas atuais não mudam)
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_numero" INTEGER;

-- A trava contra conta em dobro: um número por regra
CREATE UNIQUE INDEX IF NOT EXISTS "contas_receber_recorrencia_id_recorrencia_numero_key"
    ON "contas_receber" ("recorrencia_id", "recorrencia_numero");

DO $$
BEGIN
    -- Sempre com fim: de 1 a 120 ocorrências (a tela e o servidor pedem de 2 a 120)
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_ocorrencias_check') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_ocorrencias_check" CHECK ("ocorrencias" BETWEEN 1 AND 120);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_empresa_id_fkey') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_cliente_id_fkey') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_cliente_id_fkey"
            FOREIGN KEY ("cliente_id") REFERENCES "clientes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_categoria_id_fkey') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_categoria_id_fkey"
            FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_centro_custo_id_fkey') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_centro_custo_id_fkey"
            FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber_recorrencias"') AND conname = 'contas_receber_recorrencias_conta_bancaria_id_fkey') THEN
        ALTER TABLE "contas_receber_recorrencias"
            ADD CONSTRAINT "contas_receber_recorrencias_conta_bancaria_id_fkey"
            FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"contas_receber"') AND conname = 'contas_receber_recorrencia_id_fkey') THEN
        ALTER TABLE "contas_receber"
            ADD CONSTRAINT "contas_receber_recorrencia_id_fkey"
            FOREIGN KEY ("recorrencia_id") REFERENCES "contas_receber_recorrencias" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;

-- Conferência rápida depois de rodar:
--   SELECT count(*) FROM contas_receber_recorrencias;                       -- 0 (nasce vazia)
--   SELECT count(*) FROM contas_receber WHERE recorrencia_id IS NOT NULL;   -- 0 (nada foi tocado)
