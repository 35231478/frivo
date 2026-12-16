-- CONFIGURAR CONCILIAÇÃO › AUTOMAÇÕES (docs/fluxo-extrato/proposta.md, Parte 7, PR F11), por empresa.
--
-- O que entra (tudo ADITIVO; uma tabela nova e vazia; nenhum UPDATE):
--   "conciliacao_automacoes": as regras da empresa. Quando a descrição da linha do banco contém o "texto", o Novo
--   lançamento já vem com a descrição, a categoria, o cliente ou fornecedor e o centro de custo da regra. "tipo"
--   RECEITA vale para a linha de entrada; DESPESA, para a de saída (CHECK). Apagar a categoria, o cliente, o
--   fornecedor ou o centro de custo só limpa o campo na regra (SET NULL).
--
-- IDEMPOTENTE: IF NOT EXISTS na tabela e no índice; CHECK e chaves guardados por conrelid. Roda antes do merge,
-- depois dos dois arquivos do F10 (2027-05-21_conciliacao_*):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-22_conciliacao_automacoes.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conciliacao_automacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "descricao" TEXT,
    "categoria_id" TEXT,
    "cliente_id" TEXT,
    "fornecedor_id" TEXT,
    "centro_custo_id" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "conciliacao_automacoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "conciliacao_automacoes_empresa_id_tipo_idx" ON "conciliacao_automacoes" ("empresa_id", "tipo");

DO $$
DECLARE
    t regclass := to_regclass('"conciliacao_automacoes"');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_tipo_check') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_tipo_check" CHECK ("tipo" IN ('RECEITA', 'DESPESA'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_empresa_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_categoria_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_categoria_id_fkey"
            FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_cliente_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_cliente_id_fkey"
            FOREIGN KEY ("cliente_id") REFERENCES "clientes" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_fornecedor_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_fornecedor_id_fkey"
            FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_centro_custo_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_centro_custo_id_fkey"
            FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'conciliacao_automacoes_criado_por_id_fkey') THEN
        ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
