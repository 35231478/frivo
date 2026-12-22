-- COMPRAS E ESTOQUE (Frente F das lacunas do Conta Azul): as tabelas e colunas dos seis itens, num SQL só, para que o
-- schema.prisma mude uma vez. Cada item vem no seu PR depois deste; este PR não muda nenhuma tela.
--
--   Item 1, tabela de preço com regra automática, vigência e rascunho:
--     "tabelas_preco"."regra_percentual"   (DECIMAL(6,2), nulo)    % sobre o catálogo para item sem linha própria (−20 = 20% off)
--     "tabelas_preco"."regra_aplica_em"    (TEXT, nulo)            TODOS | SERVICOS | PRODUTOS
--     "tabelas_preco"."vigencia_inicio"    (DATE, nulo)            vigência; fora dela a tabela não vale
--     "tabelas_preco"."vigencia_fim"       (DATE, nulo)
--     "tabelas_preco"."rascunho"           (BOOLEAN, padrão false) rascunho não vale para ninguém
--     "contratos"."tabela_preco_id"        (TEXT, nulo, FK)        a tabela do contrato (no lugar da do cliente)
--   Item 2, estoque por veículo e transferência:
--     "estoque_transferencias"."origem"     (TEXT, nulo)           MANUAL = lançada no Estoque › Veículos
--     "estoque_transferencias"."observacao" (TEXT, nulo)
--   Item 3, cotação de compra e pedido recorrente:
--     tabelas "cotacoes_compra", "cotacao_compra_precos", "pedidos_compra_recorrencia",
--     "pedidos_compra_recorrencia_itens"; "pedidos_compra_interno"."recorrencia_id" (TEXT, nulo, FK)
--   Item 4, preço de venda em lote com desfazer: tabela "produto_reajustes_preco"
--   Item 5, inventário por planilha: "contagens_estoque"."origem" (TEXT, nulo; PLANILHA)
--   Item 6, variação de produto: "produtos"."produto_pai_id" (TEXT, nulo, FK para produtos), "produtos"."variacao_atributos"
--     (JSONB, nulo), "produtos"."variacao_valores" (JSONB, nulo)
--
-- Toda coluna nova é nula ou tem padrão que mantém o comportamento de hoje (rascunho = false). Nenhum dado existente é
-- copiado, alterado ou apagado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e as
-- chaves estrangeiras protegidas. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_compras_estoque_frente_f.sql

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "tabela_preco_id" TEXT;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "produto_pai_id" TEXT;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "variacao_atributos" JSONB;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "variacao_valores" JSONB;

ALTER TABLE "contagens_estoque" ADD COLUMN IF NOT EXISTS "origem" TEXT;

ALTER TABLE "estoque_transferencias" ADD COLUMN IF NOT EXISTS "observacao" TEXT;

ALTER TABLE "estoque_transferencias" ADD COLUMN IF NOT EXISTS "origem" TEXT;

ALTER TABLE "pedidos_compra_interno" ADD COLUMN IF NOT EXISTS "recorrencia_id" TEXT;

ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "rascunho" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "regra_aplica_em" TEXT;

ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "regra_percentual" DECIMAL(6,2);

ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "vigencia_fim" DATE;

ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "vigencia_inicio" DATE;

CREATE TABLE IF NOT EXISTS "cotacoes_compra" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "fornecedor_id" TEXT NOT NULL,
    "token_publico" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'AGUARDANDO',
    "prazo_entrega_dias" INTEGER,
    "validade_em" DATE,
    "frete" DECIMAL(12,2),
    "condicao_pagamento" TEXT,
    "observacao" TEXT,
    "enviada_em" TIMESTAMP(3),
    "respondida_em" TIMESTAMP(3),
    "respondida_por_id" TEXT,
    "escolhida_em" TIMESTAMP(3),
    "escolhida_por_id" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cotacoes_compra_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cotacao_compra_precos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cotacao_id" TEXT NOT NULL,
    "pedido_item_id" TEXT NOT NULL,
    "valor_unitario" DECIMAL(14,4),
    "disponivel" BOOLEAN NOT NULL DEFAULT true,
    "observacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cotacao_compra_precos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pedidos_compra_recorrencia" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "fornecedor_id" TEXT,
    "solicitante_id" TEXT NOT NULL,
    "comprador_id" TEXT,
    "motivo" TEXT,
    "observacao" TEXT,
    "frequencia" TEXT NOT NULL DEFAULT 'MENSAL',
    "intervalo" INTEGER NOT NULL DEFAULT 1,
    "proxima_em" DATE NOT NULL,
    "fim_em" DATE,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ultima_gerada_em" TIMESTAMP(3),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pedidos_compra_recorrencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pedidos_compra_recorrencia_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "recorrencia_id" TEXT NOT NULL,
    "produto_id" TEXT,
    "descricao" TEXT NOT NULL,
    "quantidade" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unidade" TEXT NOT NULL DEFAULT 'un',
    "valor_estimado" DECIMAL(12,2),
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pedidos_compra_recorrencia_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "produto_reajustes_preco" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "tipo" TEXT NOT NULL,
    "valor" DECIMAL(12,4) NOT NULL,
    "motivo" TEXT,
    "itens" JSONB NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desfeito_em" TIMESTAMP(3),
    "desfeito_por_id" TEXT,

    CONSTRAINT "produto_reajustes_preco_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cotacoes_compra_token_publico_key" ON "cotacoes_compra"("token_publico");

CREATE INDEX IF NOT EXISTS "cotacoes_compra_empresa_id_situacao_idx" ON "cotacoes_compra"("empresa_id", "situacao");

CREATE INDEX IF NOT EXISTS "cotacoes_compra_fornecedor_id_idx" ON "cotacoes_compra"("fornecedor_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cotacoes_compra_pedido_id_fornecedor_id_key" ON "cotacoes_compra"("pedido_id", "fornecedor_id");

CREATE INDEX IF NOT EXISTS "cotacao_compra_precos_pedido_item_id_idx" ON "cotacao_compra_precos"("pedido_item_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cotacao_compra_precos_cotacao_id_pedido_item_id_key" ON "cotacao_compra_precos"("cotacao_id", "pedido_item_id");

CREATE INDEX IF NOT EXISTS "pedidos_compra_recorrencia_empresa_id_ativo_proxima_em_idx" ON "pedidos_compra_recorrencia"("empresa_id", "ativo", "proxima_em");

CREATE INDEX IF NOT EXISTS "pedidos_compra_recorrencia_fornecedor_id_idx" ON "pedidos_compra_recorrencia"("fornecedor_id");

CREATE INDEX IF NOT EXISTS "pedidos_compra_recorrencia_itens_recorrencia_id_idx" ON "pedidos_compra_recorrencia_itens"("recorrencia_id");

CREATE INDEX IF NOT EXISTS "pedidos_compra_recorrencia_itens_produto_id_idx" ON "pedidos_compra_recorrencia_itens"("produto_id");

CREATE INDEX IF NOT EXISTS "produto_reajustes_preco_empresa_id_criado_em_idx" ON "produto_reajustes_preco"("empresa_id", "criado_em");

CREATE INDEX IF NOT EXISTS "contratos_tabela_preco_id_idx" ON "contratos"("tabela_preco_id");

CREATE INDEX IF NOT EXISTS "produtos_produto_pai_id_idx" ON "produtos"("produto_pai_id");

CREATE INDEX IF NOT EXISTS "pedidos_compra_interno_recorrencia_id_idx" ON "pedidos_compra_interno"("recorrencia_id");

DO $$ BEGIN
  ALTER TABLE "contratos" ADD CONSTRAINT "contratos_tabela_preco_id_fkey" FOREIGN KEY ("tabela_preco_id") REFERENCES "tabelas_preco"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "produtos" ADD CONSTRAINT "produtos_produto_pai_id_fkey" FOREIGN KEY ("produto_pai_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pedidos_compra_interno" ADD CONSTRAINT "pedidos_compra_interno_recorrencia_id_fkey" FOREIGN KEY ("recorrencia_id") REFERENCES "pedidos_compra_recorrencia"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cotacoes_compra" ADD CONSTRAINT "cotacoes_compra_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cotacoes_compra" ADD CONSTRAINT "cotacoes_compra_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos_compra_interno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cotacoes_compra" ADD CONSTRAINT "cotacoes_compra_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cotacao_compra_precos" ADD CONSTRAINT "cotacao_compra_precos_cotacao_id_fkey" FOREIGN KEY ("cotacao_id") REFERENCES "cotacoes_compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cotacao_compra_precos" ADD CONSTRAINT "cotacao_compra_precos_pedido_item_id_fkey" FOREIGN KEY ("pedido_item_id") REFERENCES "pedidos_compra_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pedidos_compra_recorrencia" ADD CONSTRAINT "pedidos_compra_recorrencia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pedidos_compra_recorrencia" ADD CONSTRAINT "pedidos_compra_recorrencia_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pedidos_compra_recorrencia_itens" ADD CONSTRAINT "pedidos_compra_recorrencia_itens_recorrencia_id_fkey" FOREIGN KEY ("recorrencia_id") REFERENCES "pedidos_compra_recorrencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pedidos_compra_recorrencia_itens" ADD CONSTRAINT "pedidos_compra_recorrencia_itens_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "produto_reajustes_preco" ADD CONSTRAINT "produto_reajustes_preco_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
