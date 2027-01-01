-- Aplicar ANTES de publicar o código.
-- Compra: a medida em que o item foi comprado (1 rolo = 15 m) e a quantidade com 3 casas, como no estoque.
-- O item do pedido segue na unidade do produto, com as colunas de sempre; aqui fica só o que elas não guardam.
-- Só cria tabela e índices: nenhum dado existente muda. Pode rodar mais de uma vez.
CREATE TABLE IF NOT EXISTS "compra_item_medidas" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "pedido_item_id" TEXT,
  "recorrencia_item_id" TEXT,
  -- Como foi comprado: 2 rolos a R$ 100,00, 1 rolo = 15 m
  "quantidade_compra" DECIMAL(15,3) NOT NULL,
  "unidade_compra" TEXT NOT NULL,
  "fator_conversao" DECIMAL(15,6) NOT NULL DEFAULT 1,
  "valor_compra" DECIMAL(15,2),
  -- Na unidade do produto: 30 m
  "quantidade" DECIMAL(15,3) NOT NULL,
  CONSTRAINT "compra_item_medidas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "compra_item_medidas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "compra_item_medidas_pedido_item_id_fkey" FOREIGN KEY ("pedido_item_id") REFERENCES "pedidos_compra_item"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "compra_item_medidas_recorrencia_item_id_fkey" FOREIGN KEY ("recorrencia_item_id") REFERENCES "pedidos_compra_recorrencia_itens"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "compra_item_medidas_pedido_item_id_key" ON "compra_item_medidas"("pedido_item_id");
CREATE UNIQUE INDEX IF NOT EXISTS "compra_item_medidas_recorrencia_item_id_key" ON "compra_item_medidas"("recorrencia_item_id");
CREATE INDEX IF NOT EXISTS "compra_item_medidas_empresa_id_idx" ON "compra_item_medidas"("empresa_id");
