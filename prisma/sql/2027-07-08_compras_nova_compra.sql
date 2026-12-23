-- NOVA COMPRA (padrão Conta Azul, linhas 635 a 659): o pedido de compra guarda o que a tela da compra pergunta.
--
--   "pedidos_compra_interno" (colunas novas)
--      "tipo_compra"        PRODUTO (padrão, como hoje) ou SERVICO (sem entrada no estoque)
--      "movimento"          COTACAO, PEDIDO ou COMPRA. Vazio nos pedidos antigos: a tela deduz pela situação
--      "data_compra"        a data da compra (vira a competência da conta a pagar)
--      "codigo_referencia"  número do fornecedor, do orçamento dele etc.
--      "categoria_id", "centro_custo_id", "conta_bancaria_id", "forma_pagamento"
--      "frete", "seguro", "impostos", "outras_despesas", "desconto"
--      "parcelas"           a condição de pagamento combinada: [{"vencimento": "AAAA-MM-DD", "valor": 0.00}]
--      "gerar_financeiro"   se a compra gera conta a pagar (padrão: gera)
--   "pedido_compra_anexos" (nova)  os arquivos da compra, no mesmo desenho de "conta_pagar_anexos".
--
--   FKs das colunas em SET NULL (a categoria, o centro ou a conta sai e a compra fica); as dos anexos em CASCADE.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN/CREATE … IF NOT EXISTS e FKs guardadas por conrelid.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum pedido existente muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-08_compras_nova_compra.sql

BEGIN;

ALTER TABLE "pedidos_compra_interno"
    ADD COLUMN IF NOT EXISTS "tipo_compra" TEXT NOT NULL DEFAULT 'PRODUTO',
    ADD COLUMN IF NOT EXISTS "movimento" TEXT,
    ADD COLUMN IF NOT EXISTS "data_compra" DATE,
    ADD COLUMN IF NOT EXISTS "codigo_referencia" TEXT,
    ADD COLUMN IF NOT EXISTS "categoria_id" TEXT,
    ADD COLUMN IF NOT EXISTS "centro_custo_id" TEXT,
    ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT,
    ADD COLUMN IF NOT EXISTS "forma_pagamento" "FormaPagamento",
    ADD COLUMN IF NOT EXISTS "frete" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "seguro" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "impostos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "outras_despesas" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "desconto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "parcelas" JSONB,
    ADD COLUMN IF NOT EXISTS "gerar_financeiro" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "pedidos_compra_interno_categoria_id_idx"
    ON "pedidos_compra_interno" ("categoria_id");
CREATE INDEX IF NOT EXISTS "pedidos_compra_interno_centro_custo_id_idx"
    ON "pedidos_compra_interno" ("centro_custo_id");
CREATE INDEX IF NOT EXISTS "pedidos_compra_interno_conta_bancaria_id_idx"
    ON "pedidos_compra_interno" ("conta_bancaria_id");

CREATE TABLE IF NOT EXISTS "pedido_compra_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pedido_compra_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "pedido_compra_anexos_pedido_id_idx"
    ON "pedido_compra_anexos" ("pedido_id");
CREATE INDEX IF NOT EXISTS "pedido_compra_anexos_empresa_id_idx"
    ON "pedido_compra_anexos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "pedido_compra_anexos_chave_arquivo_idx"
    ON "pedido_compra_anexos" ("chave_arquivo");

DO $$
DECLARE
    fk RECORD;
BEGIN
    FOR fk IN SELECT * FROM (VALUES
        ('pedidos_compra_interno', 'categoria_id', 'categorias_financeiras', 'SET NULL'),
        ('pedidos_compra_interno', 'centro_custo_id', 'centros_custo', 'SET NULL'),
        ('pedidos_compra_interno', 'conta_bancaria_id', 'contas_bancarias', 'SET NULL'),
        ('pedido_compra_anexos', 'empresa_id', 'empresas', 'CASCADE'),
        ('pedido_compra_anexos', 'pedido_id', 'pedidos_compra_interno', 'CASCADE'),
        ('pedido_compra_anexos', 'criado_por_id', 'usuarios', 'SET NULL')
    ) AS t(tabela, coluna, destino, ao_apagar)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = to_regclass(format('%I', fk.tabela)) AND conname = fk.tabela || '_' || fk.coluna || '_fkey') THEN
            EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I ("id") ON DELETE %s ON UPDATE CASCADE',
                fk.tabela, fk.tabela || '_' || fk.coluna || '_fkey', fk.coluna, fk.destino, fk.ao_apagar);
        END IF;
    END LOOP;
END $$;

COMMIT;
