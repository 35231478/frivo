-- Licitações de ponta a ponta: a ficha da licitação — leitura do edital (achados com a página), exigências de
-- habilitação, planilha de custos com BDI e proposta, lances da disputa, ata de registro de preços e os pedidos que
-- consomem o saldo; o órgão como cliente e o contrato da licitação ganha.
--
--   Colunas NOVAS em "licitacoes" (todas opcionais, nascem vazias): cliente_id, contrato_id, bdi, proposta, resumo,
--   leitura_em, ata_numero, ata_assinada_em, ata_valida_ate.
--   Tabelas NOVAS (nascem vazias): licitacao_itens, licitacao_exigencias, licitacao_lances, licitacao_achados,
--   licitacao_pedidos, licitacao_pedido_itens. Chave só para a licitação (apagar a licitação ou a empresa leva tudo).
--   Depende de "licitacoes" (prisma/sql/2027-05-09_licitacoes.sql), que já precisa estar no banco.
--   Nenhuma permissão nova: usa a "licitacao" (Visualizar para ver; Editar para mexer).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e as
-- chaves estrangeiras só se ainda não existem. Nenhuma coluna existente muda. Nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-02_licitacoes_ponta_a_ponta.sql

BEGIN;

ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "ata_assinada_em" DATE;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "ata_numero" TEXT;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "ata_valida_ate" DATE;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "bdi" JSONB;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "cliente_id" TEXT;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "contrato_id" TEXT;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "leitura_em" TIMESTAMP(3);
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "proposta" JSONB;
ALTER TABLE "licitacoes" ADD COLUMN IF NOT EXISTS "resumo" TEXT;

CREATE TABLE IF NOT EXISTS "licitacao_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "lote" TEXT,
    "numero" TEXT,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "custo_unitario" DECIMAL(14,4),
    "preco_referencia" DECIMAL(14,4),
    "preco_final" DECIMAL(14,4),
    "pagina" INTEGER,
    "trecho" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licitacao_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "licitacao_exigencias" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "descricao" TEXT NOT NULL,
    "grupo" TEXT,
    "tipo_documento" TEXT,
    "documento_id" TEXT,
    "conferida_em" TIMESTAMP(3),
    "conferida_por_id" TEXT,
    "pagina" INTEGER,
    "trecho" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licitacao_exigencias_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "licitacao_lances" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "quando" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nosso" BOOLEAN NOT NULL DEFAULT true,
    "licitante" TEXT,
    "observacao" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licitacao_lances_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "licitacao_achados" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "detalhe" JSONB,
    "pagina" INTEGER,
    "trecho" TEXT,
    "situacao" TEXT NOT NULL DEFAULT 'SUGERIDO',
    "destino_id" TEXT,
    "revisado_por_id" TEXT,
    "revisado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licitacao_achados_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "licitacao_pedidos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "observacao" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licitacao_pedidos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "licitacao_pedido_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "pedido_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "quantidade" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "licitacao_pedido_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "licitacao_itens_licitacao_id_idx" ON "licitacao_itens"("licitacao_id");
CREATE INDEX IF NOT EXISTS "licitacao_exigencias_licitacao_id_idx" ON "licitacao_exigencias"("licitacao_id");
CREATE INDEX IF NOT EXISTS "licitacao_lances_licitacao_id_idx" ON "licitacao_lances"("licitacao_id");
CREATE INDEX IF NOT EXISTS "licitacao_achados_licitacao_id_idx" ON "licitacao_achados"("licitacao_id");
CREATE INDEX IF NOT EXISTS "licitacao_pedidos_licitacao_id_idx" ON "licitacao_pedidos"("licitacao_id");
CREATE INDEX IF NOT EXISTS "licitacao_pedido_itens_item_id_idx" ON "licitacao_pedido_itens"("item_id");
CREATE UNIQUE INDEX IF NOT EXISTS "licitacao_pedido_itens_pedido_id_item_id_key" ON "licitacao_pedido_itens"("pedido_id", "item_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_itens_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_itens"')
  ) THEN
    ALTER TABLE "licitacao_itens" ADD CONSTRAINT "licitacao_itens_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_exigencias_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_exigencias"')
  ) THEN
    ALTER TABLE "licitacao_exigencias" ADD CONSTRAINT "licitacao_exigencias_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_lances_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_lances"')
  ) THEN
    ALTER TABLE "licitacao_lances" ADD CONSTRAINT "licitacao_lances_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_achados_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_achados"')
  ) THEN
    ALTER TABLE "licitacao_achados" ADD CONSTRAINT "licitacao_achados_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_pedidos_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_pedidos"')
  ) THEN
    ALTER TABLE "licitacao_pedidos" ADD CONSTRAINT "licitacao_pedidos_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_pedido_itens_pedido_id_fkey' AND conrelid = to_regclass('"licitacao_pedido_itens"')
  ) THEN
    ALTER TABLE "licitacao_pedido_itens" ADD CONSTRAINT "licitacao_pedido_itens_pedido_id_fkey"
      FOREIGN KEY ("pedido_id") REFERENCES "licitacao_pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_pedido_itens_item_id_fkey' AND conrelid = to_regclass('"licitacao_pedido_itens"')
  ) THEN
    ALTER TABLE "licitacao_pedido_itens" ADD CONSTRAINT "licitacao_pedido_itens_item_id_fkey"
      FOREIGN KEY ("item_id") REFERENCES "licitacao_itens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
