-- PROJETOS / OBRAS — O-2 (PR A): as planilhas da obra.
--
--   1. "projeto_capitulos" (tabela nova): os capítulos de uma planilha da obra — "planilha" diz qual é (CONTRATO: o que
--      foi vendido; CUSTO: a interna, só com a permissão de custo), a ordem, o código, o nome e, no custo, o grupo do
--      resultado (MATERIAL, MAO_DE_OBRA, TERCEIROS, INDIRETOS, IMPOSTOS).
--   2. "projeto_itens" (tabela nova): os itens — código, descrição, unidade, quantidade e valor unitário (o preço no
--      contrato; o custo unitário no custo), a etapa que o item mede, a ORIGEM (CONTRATO ou ADITIVO, com "aditivo_id" para
--      a O-6, sem chave estrangeira até a tabela de aditivos existir), o produto do catálogo e a mão de obra (função,
--      pessoas, dias e de onde veio o custo por dia, congelado na obra).
--   3. "projeto_etapas"."valor" (coluna nova, opcional): o valor da etapa no contrato — a obra simples usa as etapas com
--      valor no lugar da planilha.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas tabelas novas e UMA coluna
-- opcional em tabela da própria obra (projeto_etapas, da O-1), com os índices e as chaves estrangeiras nos nomes que o
-- Prisma gera. Nada existente é removido nem alterado; nenhuma linha muda; nenhum perfil é tocado. Não cria enum.
-- Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (projetos, projeto_etapas), já em produção.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-14_projetos_o2_planilhas.sql

BEGIN;

ALTER TABLE "projeto_etapas" ADD COLUMN IF NOT EXISTS "valor" DECIMAL(14,2);

CREATE TABLE IF NOT EXISTS "projeto_capitulos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "planilha" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "codigo" TEXT,
    "nome" TEXT NOT NULL,
    "grupo" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_capitulos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "capitulo_id" TEXT NOT NULL,
    "planilha" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "codigo" TEXT,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "valor_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "etapa_id" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'CONTRATO',
    "aditivo_id" TEXT,
    "produto_id" TEXT,
    "cargo_id" TEXT,
    "pessoas" DECIMAL(8,2),
    "dias" DECIMAL(8,2),
    "custo_dia_origem" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "projeto_capitulos_projeto_id_planilha_ordem_idx" ON "projeto_capitulos"("projeto_id", "planilha", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_capitulos_empresa_id_idx" ON "projeto_capitulos"("empresa_id");

CREATE INDEX IF NOT EXISTS "projeto_itens_projeto_id_planilha_idx" ON "projeto_itens"("projeto_id", "planilha");

CREATE INDEX IF NOT EXISTS "projeto_itens_capitulo_id_ordem_idx" ON "projeto_itens"("capitulo_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_itens_etapa_id_idx" ON "projeto_itens"("etapa_id");

CREATE INDEX IF NOT EXISTS "projeto_itens_produto_id_idx" ON "projeto_itens"("produto_id");

CREATE INDEX IF NOT EXISTS "projeto_itens_cargo_id_idx" ON "projeto_itens"("cargo_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_capitulos_projeto_id_fkey' AND conrelid = to_regclass('"projeto_capitulos"')) THEN
    ALTER TABLE "projeto_capitulos" ADD CONSTRAINT "projeto_capitulos_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_projeto_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_capitulo_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_capitulo_id_fkey"
      FOREIGN KEY ("capitulo_id") REFERENCES "projeto_capitulos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_etapa_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_etapa_id_fkey"
      FOREIGN KEY ("etapa_id") REFERENCES "projeto_etapas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_produto_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_itens_cargo_id_fkey' AND conrelid = to_regclass('"projeto_itens"')) THEN
    ALTER TABLE "projeto_itens" ADD CONSTRAINT "projeto_itens_cargo_id_fkey"
      FOREIGN KEY ("cargo_id") REFERENCES "cargos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
