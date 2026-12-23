-- Produtos como no Conta Azul, lote 4 (só acrescenta; pode rodar mais de uma vez).
--  1. Tipo do item, pesos e dimensões do produto.
--  2. Conversão de unidade na compra: 1 unidade da compra = fator na unidade do estoque; fornecedor vazio = qualquer um.
--  3. Fotos do produto (até 5, com descrição).
--  4. Impressões de etiqueta guardadas com nome.

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "tipo_item" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "profundidade_cm" DECIMAL(10,2);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "largura_cm" DECIMAL(10,2);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "altura_cm" DECIMAL(10,2);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "volume_m3" DECIMAL(12,6);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "peso_liquido_kg" DECIMAL(12,3);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "peso_bruto_kg" DECIMAL(12,3);

CREATE TABLE IF NOT EXISTS "produto_conversoes_compra" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "produto_id" TEXT NOT NULL,
  "fornecedor_id" TEXT,
  "unidade" TEXT NOT NULL,
  "fator" DECIMAL(15,6) NOT NULL,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "produto_conversoes_compra_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "produto_conversoes_compra_empresa_id_idx" ON "produto_conversoes_compra" ("empresa_id");
CREATE INDEX IF NOT EXISTS "produto_conversoes_compra_produto_id_idx" ON "produto_conversoes_compra" ("produto_id");
CREATE INDEX IF NOT EXISTS "produto_conversoes_compra_fornecedor_id_idx" ON "produto_conversoes_compra" ("fornecedor_id");

CREATE TABLE IF NOT EXISTS "produto_fotos" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "produto_id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "descricao" TEXT,
  "tipo" TEXT NOT NULL,
  "tamanho" INTEGER NOT NULL,
  "conteudo" TEXT NOT NULL DEFAULT '',
  "chave_arquivo" TEXT,
  "sha256" TEXT,
  "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
  "criado_por_id" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "produto_fotos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "produto_fotos_empresa_id_idx" ON "produto_fotos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "produto_fotos_produto_id_idx" ON "produto_fotos" ("produto_id");
CREATE INDEX IF NOT EXISTS "produto_fotos_chave_arquivo_idx" ON "produto_fotos" ("chave_arquivo");

CREATE TABLE IF NOT EXISTS "etiquetas_impressoes" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "config" JSONB NOT NULL,
  "criado_por_id" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "etiquetas_impressoes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "etiquetas_impressoes_empresa_id_criado_em_idx" ON "etiquetas_impressoes" ("empresa_id", "criado_em");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_conversoes_compra_empresa_id_fkey') THEN
    ALTER TABLE "produto_conversoes_compra" ADD CONSTRAINT "produto_conversoes_compra_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_conversoes_compra_produto_id_fkey') THEN
    ALTER TABLE "produto_conversoes_compra" ADD CONSTRAINT "produto_conversoes_compra_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_conversoes_compra_fornecedor_id_fkey') THEN
    ALTER TABLE "produto_conversoes_compra" ADD CONSTRAINT "produto_conversoes_compra_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_conversoes_compra_fator_positivo') THEN
    ALTER TABLE "produto_conversoes_compra" ADD CONSTRAINT "produto_conversoes_compra_fator_positivo" CHECK ("fator" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_fotos_empresa_id_fkey') THEN
    ALTER TABLE "produto_fotos" ADD CONSTRAINT "produto_fotos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_fotos_produto_id_fkey') THEN
    ALTER TABLE "produto_fotos" ADD CONSTRAINT "produto_fotos_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produto_fotos_criado_por_id_fkey') THEN
    ALTER TABLE "produto_fotos" ADD CONSTRAINT "produto_fotos_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'etiquetas_impressoes_empresa_id_fkey') THEN
    ALTER TABLE "etiquetas_impressoes" ADD CONSTRAINT "etiquetas_impressoes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'etiquetas_impressoes_criado_por_id_fkey') THEN
    ALTER TABLE "etiquetas_impressoes" ADD CONSTRAINT "etiquetas_impressoes_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
