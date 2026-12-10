-- CONCILIAÇÃO BANCÁRIA (docs/fluxo-extrato/proposta.md, Parte 7, PR F10): o extrato do banco (arquivo OFX) ligado
-- aos movimentos do Frivo, lado a lado como no Conta Azul.
--
-- O que entra (tudo ADITIVO; três tabelas novas e vazias; nenhuma tabela existente muda; nenhum UPDATE):
--   1. "extrato_importacoes": cada arquivo importado numa conta (nome, período, quantas linhas novas e repetidas,
--      quem importou e quando: a "Última importação" do detalhe da conta). O arquivo em si não é guardado.
--   2. "extrato_itens": cada linha do extrato do banco (data, valor com sinal, descrição, documento e o
--      identificador do banco, FITID). Única por (conta, identificador): importar de novo o mesmo período não
--      duplica. "situacao": PENDENTE, CONCILIADO ou ARQUIVADO (texto, por CHECK). RESTRICT na conta: conta com
--      extrato importado não se exclui (inativa).
--   3. "conciliacoes": a ligação de uma linha do banco com um movimento do Frivo: um recebimento, um pagamento ou
--      uma transferência (exatamente um dos três, por CHECK). Uma linha pode ter mais de uma ligação (um depósito
--      que paga duas contas). Desfazer guarda quem e quando ("desfeita_em"). Nenhum valor é guardado aqui.
--      Além do que o Prisma cria, dois índices únicos parciais: cada recebimento e cada pagamento fica em uma
--      ligação ativa só.
--
-- IDEMPOTENTE: IF NOT EXISTS nas tabelas e índices; chaves e CHECKs guardados por conrelid. Roda antes do merge:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-21_conciliacao_bancaria.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "extrato_importacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_bancaria_id" TEXT NOT NULL,
    "arquivo_nome" TEXT NOT NULL,
    "formato" TEXT NOT NULL DEFAULT 'OFX',
    "periodo_inicio" DATE,
    "periodo_fim" DATE,
    "itens_novos" INTEGER NOT NULL DEFAULT 0,
    "itens_repetidos" INTEGER NOT NULL DEFAULT 0,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "extrato_importacoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "extrato_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_bancaria_id" TEXT NOT NULL,
    "importacao_id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "descricao" TEXT NOT NULL,
    "documento" TEXT,
    "id_banco" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'PENDENTE',
    "arquivado_por_id" TEXT,
    "arquivado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "extrato_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "conciliacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "extrato_item_id" TEXT NOT NULL,
    "recebimento_id" TEXT,
    "pagamento_id" TEXT,
    "transferencia_id" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desfeita_em" TIMESTAMP(3),
    "desfeita_por_id" TEXT,
    CONSTRAINT "conciliacoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "extrato_importacoes_empresa_id_conta_bancaria_id_idx" ON "extrato_importacoes" ("empresa_id", "conta_bancaria_id");
CREATE INDEX IF NOT EXISTS "extrato_itens_empresa_id_conta_bancaria_id_data_idx" ON "extrato_itens" ("empresa_id", "conta_bancaria_id", "data");
CREATE INDEX IF NOT EXISTS "extrato_itens_empresa_id_situacao_idx" ON "extrato_itens" ("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "extrato_itens_importacao_id_idx" ON "extrato_itens" ("importacao_id");
CREATE UNIQUE INDEX IF NOT EXISTS "extrato_itens_conta_bancaria_id_id_banco_key" ON "extrato_itens" ("conta_bancaria_id", "id_banco");
CREATE INDEX IF NOT EXISTS "conciliacoes_empresa_id_idx" ON "conciliacoes" ("empresa_id");
CREATE INDEX IF NOT EXISTS "conciliacoes_extrato_item_id_idx" ON "conciliacoes" ("extrato_item_id");
CREATE INDEX IF NOT EXISTS "conciliacoes_recebimento_id_idx" ON "conciliacoes" ("recebimento_id");
CREATE INDEX IF NOT EXISTS "conciliacoes_pagamento_id_idx" ON "conciliacoes" ("pagamento_id");
CREATE INDEX IF NOT EXISTS "conciliacoes_transferencia_id_idx" ON "conciliacoes" ("transferencia_id");
-- A mais (o Prisma não descreve índice parcial): um recebimento ou um pagamento fica em uma ligação ativa só
CREATE UNIQUE INDEX IF NOT EXISTS "conciliacoes_recebimento_ativa_key" ON "conciliacoes" ("recebimento_id") WHERE "desfeita_em" IS NULL AND "recebimento_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "conciliacoes_pagamento_ativa_key" ON "conciliacoes" ("pagamento_id") WHERE "desfeita_em" IS NULL AND "pagamento_id" IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_itens"') AND conname = 'extrato_itens_situacao_check') THEN
        ALTER TABLE "extrato_itens" ADD CONSTRAINT "extrato_itens_situacao_check" CHECK ("situacao" IN ('PENDENTE', 'CONCILIADO', 'ARQUIVADO'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_um_movimento_check') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_um_movimento_check" CHECK (num_nonnulls("recebimento_id", "pagamento_id", "transferencia_id") = 1);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_importacoes"') AND conname = 'extrato_importacoes_empresa_id_fkey') THEN
        ALTER TABLE "extrato_importacoes" ADD CONSTRAINT "extrato_importacoes_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_importacoes"') AND conname = 'extrato_importacoes_conta_bancaria_id_fkey') THEN
        ALTER TABLE "extrato_importacoes" ADD CONSTRAINT "extrato_importacoes_conta_bancaria_id_fkey"
            FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_importacoes"') AND conname = 'extrato_importacoes_criado_por_id_fkey') THEN
        ALTER TABLE "extrato_importacoes" ADD CONSTRAINT "extrato_importacoes_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_itens"') AND conname = 'extrato_itens_empresa_id_fkey') THEN
        ALTER TABLE "extrato_itens" ADD CONSTRAINT "extrato_itens_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_itens"') AND conname = 'extrato_itens_conta_bancaria_id_fkey') THEN
        ALTER TABLE "extrato_itens" ADD CONSTRAINT "extrato_itens_conta_bancaria_id_fkey"
            FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_itens"') AND conname = 'extrato_itens_importacao_id_fkey') THEN
        ALTER TABLE "extrato_itens" ADD CONSTRAINT "extrato_itens_importacao_id_fkey"
            FOREIGN KEY ("importacao_id") REFERENCES "extrato_importacoes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"extrato_itens"') AND conname = 'extrato_itens_arquivado_por_id_fkey') THEN
        ALTER TABLE "extrato_itens" ADD CONSTRAINT "extrato_itens_arquivado_por_id_fkey"
            FOREIGN KEY ("arquivado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_empresa_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_extrato_item_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_extrato_item_id_fkey"
            FOREIGN KEY ("extrato_item_id") REFERENCES "extrato_itens" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_recebimento_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_recebimento_id_fkey"
            FOREIGN KEY ("recebimento_id") REFERENCES "conta_receber_recebimentos" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_pagamento_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_pagamento_id_fkey"
            FOREIGN KEY ("pagamento_id") REFERENCES "pagamentos_conta_pagar" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_transferencia_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_transferencia_id_fkey"
            FOREIGN KEY ("transferencia_id") REFERENCES "transferencias_contas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_criado_por_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_desfeita_por_id_fkey') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_desfeita_por_id_fkey"
            FOREIGN KEY ("desfeita_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
