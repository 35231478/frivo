-- Tabelas de preços e Marcas como no Conta Azul, lote 3 (só acrescenta; pode rodar mais de uma vez).
--  1. Marcas: cadastro próprio da empresa, escolhido no produto.
--  2. Arredondamento dos preços da regra de ajuste da tabela: vazio (sem), INTEIRO (,00), NOVENTA (,90) ou NOVENTA_E_NOVE (,99).

CREATE TABLE IF NOT EXISTS "marcas" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "marcas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "marcas_empresa_id_ativo_idx" ON "marcas" ("empresa_id", "ativo");
-- Nome único na empresa, sem diferença de maiúsculas
CREATE UNIQUE INDEX IF NOT EXISTS "marcas_empresa_id_nome_unico" ON "marcas" ("empresa_id", lower("nome"));

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "marca_id" TEXT;
ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "regra_arredondamento" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marcas_empresa_id_fkey') THEN
    ALTER TABLE "marcas" ADD CONSTRAINT "marcas_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produtos_marca_id_fkey') THEN
    ALTER TABLE "produtos" ADD CONSTRAINT "produtos_marca_id_fkey"
      FOREIGN KEY ("marca_id") REFERENCES "marcas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tabelas_preco_arredondamento_valido') THEN
    ALTER TABLE "tabelas_preco" ADD CONSTRAINT "tabelas_preco_arredondamento_valido"
      CHECK ("regra_arredondamento" IS NULL OR "regra_arredondamento" IN ('INTEIRO', 'NOVENTA', 'NOVENTA_E_NOVE'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "produtos_marca_id_idx" ON "produtos" ("marca_id");
