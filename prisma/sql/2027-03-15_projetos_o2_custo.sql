-- PROJETOS / OBRAS — O-2 (PR B): a planilha de custo — os modelos de composição e os capítulos padrão da empresa.
--
--   1. "projeto_composicoes" (tabela nova): os MODELOS DE COMPOSIÇÃO da empresa (ex.: "Ponto de split 12.000"), com a
--      unidade em que o multiplicador conta e o grupo do resultado que sugerem.
--   2. "projeto_composicao_itens" (tabela nova): os itens de cada modelo, por 1 unidade do modelo — descrição, unidade,
--      quantidade, custo unitário e o produto do catálogo (opcional; apagar o produto só solta o item).
--   3. "projeto_capitulos_padrao" (tabela nova): os capítulos padrão da planilha de custo da empresa (nome e grupo, na
--      ordem). Sem nenhum gravado, valem os do sistema.
--
-- A planilha de custo da obra usa as tabelas da O-2 (PR A): "projeto_capitulos" e "projeto_itens" com planilha = 'CUSTO'.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): três tabelas novas, com os índices
-- e as chaves estrangeiras nos nomes que o Prisma gera. Nenhuma tabela ou coluna existente muda; nenhuma linha muda;
-- nenhum perfil é tocado (a permissão nova "Projetos › Ver custo e margem" fica desligada em todo perfil existente: o
-- dono liga). Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-14_projetos_o2_planilhas.sql, já em produção.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-15_projetos_o2_custo.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "projeto_composicoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "unidade" TEXT,
    "grupo" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_composicoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_composicao_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "composicao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "custo_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "produto_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_composicao_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_capitulos_padrao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "grupo" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_capitulos_padrao_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_composicoes_empresa_id_nome_key" ON "projeto_composicoes"("empresa_id", "nome");

CREATE INDEX IF NOT EXISTS "projeto_composicao_itens_composicao_id_ordem_idx" ON "projeto_composicao_itens"("composicao_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_composicao_itens_empresa_id_idx" ON "projeto_composicao_itens"("empresa_id");

CREATE INDEX IF NOT EXISTS "projeto_composicao_itens_produto_id_idx" ON "projeto_composicao_itens"("produto_id");

CREATE INDEX IF NOT EXISTS "projeto_capitulos_padrao_empresa_id_ordem_idx" ON "projeto_capitulos_padrao"("empresa_id", "ordem");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_composicao_itens_composicao_id_fkey' AND conrelid = to_regclass('"projeto_composicao_itens"')) THEN
    ALTER TABLE "projeto_composicao_itens" ADD CONSTRAINT "projeto_composicao_itens_composicao_id_fkey"
      FOREIGN KEY ("composicao_id") REFERENCES "projeto_composicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_composicao_itens_produto_id_fkey' AND conrelid = to_regclass('"projeto_composicao_itens"')) THEN
    ALTER TABLE "projeto_composicao_itens" ADD CONSTRAINT "projeto_composicao_itens_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
