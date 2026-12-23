-- Produtos como no Conta Azul, lote 1 (só acrescenta; pode rodar mais de uma vez).
--  1. Código (SKU) digitado pela empresa. O número sequencial (produtos.codigo) continua e é a chave da planilha.
--  2. O kit na lista de Produtos: cada kit de material aponta para o produto que o representa (código, preço e situação).
--     Os kits que já existem ganham o produto pelo sistema, na primeira vez em que a lista abre (nenhum dado muda aqui).
--  3. O valor unitário de cada item dentro do kit (vazio = o valor de venda do produto).

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "sku" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "produtos_empresa_sku_unico" ON "produtos" ("empresa_id", upper("sku")) WHERE "sku" IS NOT NULL;

ALTER TABLE "kits_material" ADD COLUMN IF NOT EXISTS "produto_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "kits_material_produto_id_key" ON "kits_material" ("produto_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kits_material_produto_id_fkey') THEN
    ALTER TABLE "kits_material" ADD CONSTRAINT "kits_material_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "kit_material_itens" ADD COLUMN IF NOT EXISTS "valor_unitario" DECIMAL(10,2);
