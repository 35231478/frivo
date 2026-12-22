-- Lacunas de Compras e Estoque (Reservado/Esgotado, ajuste de custo médio, bloqueio de saída sem estoque, compra sem NF).
-- Só ADITIVO e IDEMPOTENTE: cria 1 coluna em configuracoes, 1 coluna em contas_pagar e 2 tabelas novas.
-- Não apaga, não renomeia e não muda tipo de nada que existe; rodar duas vezes não faz nada na segunda.

-- 1) Preferência: bloquear a saída que deixaria o saldo negativo (padrão desligado = como sempre)
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "bloquear_estoque_negativo" BOOLEAN NOT NULL DEFAULT false;

-- 2) Conta a pagar gerada pelo recebimento sem NF (sem FK; nula em todas as contas que existem)
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "recebimento_compra_id" TEXT;
CREATE INDEX IF NOT EXISTS "contas_pagar_recebimento_compra_id_idx" ON "contas_pagar" ("recebimento_compra_id");

-- 3) Recebimento sem NF do pedido de compra
CREATE TABLE IF NOT EXISTS "pedidos_compra_recebimentos" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "pedido_id" TEXT NOT NULL,
  "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valor_produtos" DECIMAL(14,2) NOT NULL,
  "frete" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "seguro" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "impostos" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "outras_despesas" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "desconto" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "valor_total" DECIMAL(14,2) NOT NULL,
  "parcelas" INTEGER NOT NULL DEFAULT 1,
  "observacao" TEXT,
  "usuario_id" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pedidos_compra_recebimentos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "pedidos_compra_recebimentos_empresa_id_pedido_id_idx" ON "pedidos_compra_recebimentos" ("empresa_id", "pedido_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_recebimentos_pedido_id_fkey') THEN
    ALTER TABLE "pedidos_compra_recebimentos" ADD CONSTRAINT "pedidos_compra_recebimentos_pedido_id_fkey"
      FOREIGN KEY ("pedido_id") REFERENCES "pedidos_compra_interno"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 4) Itens do recebimento (quantidade, preço e custo com o rateio, na unidade do produto)
CREATE TABLE IF NOT EXISTS "pedidos_compra_recebimento_itens" (
  "id" TEXT NOT NULL,
  "recebimento_id" TEXT NOT NULL,
  "pedido_item_id" TEXT NOT NULL,
  "produto_id" TEXT,
  "quantidade" DECIMAL(15,4) NOT NULL,
  "valor_unitario" DECIMAL(15,4) NOT NULL,
  "custo_unitario" DECIMAL(15,4) NOT NULL,
  "quantidade_devolvida" DECIMAL(15,4) NOT NULL DEFAULT 0,
  CONSTRAINT "pedidos_compra_recebimento_itens_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "pedidos_compra_recebimento_itens_pedido_item_id_idx" ON "pedidos_compra_recebimento_itens" ("pedido_item_id");
CREATE INDEX IF NOT EXISTS "pedidos_compra_recebimento_itens_recebimento_id_idx" ON "pedidos_compra_recebimento_itens" ("recebimento_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_recebimento_itens_recebimento_id_fkey') THEN
    ALTER TABLE "pedidos_compra_recebimento_itens" ADD CONSTRAINT "pedidos_compra_recebimento_itens_recebimento_id_fkey"
      FOREIGN KEY ("recebimento_id") REFERENCES "pedidos_compra_recebimentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_recebimento_itens_pedido_item_id_fkey') THEN
    ALTER TABLE "pedidos_compra_recebimento_itens" ADD CONSTRAINT "pedidos_compra_recebimento_itens_pedido_item_id_fkey"
      FOREIGN KEY ("pedido_item_id") REFERENCES "pedidos_compra_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 5) Chaves dos recebimentos: quem recebeu (usuarios) e a conta a pagar gerada (contas_pagar). As colunas já existem
--    (vazias nas linhas antigas); a chave só passa a conferir o vínculo. Apagar o usuário ou o recebimento deixa nulo.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_recebimentos_usuario_id_fkey') THEN
    ALTER TABLE "pedidos_compra_recebimentos" ADD CONSTRAINT "pedidos_compra_recebimentos_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_recebimento_compra_id_fkey') THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_recebimento_compra_id_fkey"
      FOREIGN KEY ("recebimento_compra_id") REFERENCES "pedidos_compra_recebimentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
