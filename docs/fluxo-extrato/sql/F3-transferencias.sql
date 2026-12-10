-- RASCUNHO (fase 1, docs/fluxo-extrato/proposta.md, Parte 3). Não rodar daqui: no PR F3 ele vira
-- prisma/sql/AAAA-MM-DD_transferencias_contas.sql e roda antes do merge.
--
-- TRANSFERÊNCIA ENTRE CONTAS: o dinheiro que passa de uma conta da empresa para outra.
--
-- O que entra (tudo ADITIVO; nada é removido, alterado nem preenchido):
--   "transferencias_contas", nova e vazia. Cada linha é uma transferência: conta de origem, conta de destino,
--   data, valor (maior que zero), descrição e observação. Excluir guarda quem e quando ("excluida_em"): a
--   transferência sai de todas as somas e fica no histórico, como o estorno do recebimento.
--   O saldo NÃO é guardado em lugar nenhum: é calculado (lib/financeiro/movimentos.ts).
--
-- IDEMPOTENTE: IF NOT EXISTS em tabela e índices; cada chave estrangeira e cada CHECK só é criado quando ainda
-- não existe NESTA TABELA (guarda por conrelid, como em 2027-01-04_contas_pagar_recorrentes.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/AAAA-MM-DD_transferencias_contas.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "transferencias_contas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_origem_id" TEXT NOT NULL,
    "conta_destino_id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "descricao" TEXT NOT NULL,
    "observacao" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "excluida_em" TIMESTAMP(3),
    "excluida_por_id" TEXT,

    CONSTRAINT "transferencias_contas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "transferencias_contas_empresa_id_data_idx" ON "transferencias_contas" ("empresa_id", "data");
CREATE INDEX IF NOT EXISTS "transferencias_contas_conta_origem_id_idx" ON "transferencias_contas" ("conta_origem_id");
CREATE INDEX IF NOT EXISTS "transferencias_contas_conta_destino_id_idx" ON "transferencias_contas" ("conta_destino_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_valor_check') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_valor_check" CHECK ("valor" > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_contas_check') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_contas_check" CHECK ("conta_origem_id" <> "conta_destino_id");
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_empresa_id_fkey') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    -- RESTRICT: conta com transferência não se exclui (inativa), como a conta com recebimento hoje
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_conta_origem_id_fkey') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_conta_origem_id_fkey"
            FOREIGN KEY ("conta_origem_id") REFERENCES "contas_bancarias" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_conta_destino_id_fkey') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_conta_destino_id_fkey"
            FOREIGN KEY ("conta_destino_id") REFERENCES "contas_bancarias" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_criado_por_id_fkey') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencias_contas"') AND conname = 'transferencias_contas_excluida_por_id_fkey') THEN
        ALTER TABLE "transferencias_contas" ADD CONSTRAINT "transferencias_contas_excluida_por_id_fkey"
            FOREIGN KEY ("excluida_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
