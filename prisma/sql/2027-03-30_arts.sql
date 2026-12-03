-- ARTs (anotações de 01/12, parte D): o cadastro único da ART por cliente, os itens (locais/contratos; na ART
-- múltipla, com contratante, vigência e PDF próprios), o histórico dos envios e o link de renovação do RT.
--
--   Tabelas NOVAS: "arts", "art_itens", "art_envios", "art_renovacoes" (nascem vazias).
--   "pmocs" e "orcamentos": coluna nova "art_id" (vazia; aponta para a ART do cadastro).
--   "configuracoes": "art_renovacao_auto" (false: nada é enviado até a empresa ligar), "art_aviso_dias" (30),
--     "art_lembrete_dias" (7) e "art_email_escritorio" (vazia).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS e
-- as chaves estrangeiras só se ainda não existem. Nenhuma coluna existente muda: "art_numero", "art_vencimento" e o
-- arquivo da ART do PMOC continuam onde estão (viram espelho). Nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-30_arts.sql
-- Depois (opcional, recomendado): docs/sql-opcional/arts-migrar-existentes.sql leva as ARTs digitadas hoje
-- (contratos, PMOCs) para o cadastro.

BEGIN;


ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "art_aviso_dias" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "art_email_escritorio" TEXT;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "art_lembrete_dias" INTEGER NOT NULL DEFAULT 7;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "art_renovacao_auto" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "art_id" TEXT;

ALTER TABLE "pmocs" ADD COLUMN IF NOT EXISTS "art_id" TEXT;

CREATE TABLE IF NOT EXISTS "arts" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'INDIVIDUAL',
    "responsavel_tecnico_id" TEXT,
    "registro_rt" TEXT,
    "inicio" DATE,
    "termino" DATE,
    "valor" DECIMAL(12,2),
    "observacao" TEXT,
    "arquivo_nome" TEXT,
    "arquivo_tipo" TEXT,
    "arquivo_tamanho" INTEGER,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "encerrada_em" TIMESTAMP(3),
    "substituida_por_id" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "arts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "art_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "art_id" TEXT NOT NULL,
    "contrato_id" TEXT,
    "unidade_id" TEXT,
    "contratante" TEXT,
    "inicio" DATE,
    "termino" DATE,
    "arquivo_nome" TEXT,
    "arquivo_tipo" TEXT,
    "arquivo_tamanho" INTEGER,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "encerrado_em" TIMESTAMP(3),
    "substituido_por_art_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "art_itens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "art_envios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "art_id" TEXT NOT NULL,
    "art_item_id" TEXT,
    "chave" TEXT,
    "etapa" TEXT NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'EMAIL',
    "para" TEXT,
    "cc" TEXT,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "erro" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "art_envios_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "art_renovacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "art_id" TEXT NOT NULL,
    "art_item_id" TEXT,
    "token_hash" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "usado_em" TIMESTAMP(3),
    "nova_art_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "art_renovacoes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "arts_empresa_id_cliente_id_idx" ON "arts"("empresa_id", "cliente_id");
CREATE UNIQUE INDEX IF NOT EXISTS "arts_empresa_id_numero_key" ON "arts"("empresa_id", "numero");
CREATE INDEX IF NOT EXISTS "art_itens_art_id_idx" ON "art_itens"("art_id");
CREATE INDEX IF NOT EXISTS "art_itens_empresa_id_contrato_id_idx" ON "art_itens"("empresa_id", "contrato_id");
CREATE INDEX IF NOT EXISTS "art_envios_art_id_criado_em_idx" ON "art_envios"("art_id", "criado_em");
CREATE UNIQUE INDEX IF NOT EXISTS "art_envios_empresa_id_chave_key" ON "art_envios"("empresa_id", "chave");
CREATE UNIQUE INDEX IF NOT EXISTS "art_renovacoes_token_hash_key" ON "art_renovacoes"("token_hash");
CREATE INDEX IF NOT EXISTS "art_renovacoes_art_id_idx" ON "art_renovacoes"("art_id");
CREATE INDEX IF NOT EXISTS "orcamentos_art_id_idx" ON "orcamentos"("art_id");
CREATE INDEX IF NOT EXISTS "pmocs_art_id_idx" ON "pmocs"("art_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orcamentos_art_id_fkey' AND conrelid = to_regclass('"orcamentos"')
  ) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_art_id_fkey"
      FOREIGN KEY ("art_id") REFERENCES "arts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pmocs_art_id_fkey' AND conrelid = to_regclass('"pmocs"')
  ) THEN
    ALTER TABLE "pmocs" ADD CONSTRAINT "pmocs_art_id_fkey"
      FOREIGN KEY ("art_id") REFERENCES "arts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'arts_empresa_id_fkey' AND conrelid = to_regclass('"arts"')
  ) THEN
    ALTER TABLE "arts" ADD CONSTRAINT "arts_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'arts_cliente_id_fkey' AND conrelid = to_regclass('"arts"')
  ) THEN
    ALTER TABLE "arts" ADD CONSTRAINT "arts_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'arts_responsavel_tecnico_id_fkey' AND conrelid = to_regclass('"arts"')
  ) THEN
    ALTER TABLE "arts" ADD CONSTRAINT "arts_responsavel_tecnico_id_fkey"
      FOREIGN KEY ("responsavel_tecnico_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'arts_substituida_por_id_fkey' AND conrelid = to_regclass('"arts"')
  ) THEN
    ALTER TABLE "arts" ADD CONSTRAINT "arts_substituida_por_id_fkey"
      FOREIGN KEY ("substituida_por_id") REFERENCES "arts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_itens_art_id_fkey' AND conrelid = to_regclass('"art_itens"')
  ) THEN
    ALTER TABLE "art_itens" ADD CONSTRAINT "art_itens_art_id_fkey"
      FOREIGN KEY ("art_id") REFERENCES "arts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_itens_contrato_id_fkey' AND conrelid = to_regclass('"art_itens"')
  ) THEN
    ALTER TABLE "art_itens" ADD CONSTRAINT "art_itens_contrato_id_fkey"
      FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_itens_unidade_id_fkey' AND conrelid = to_regclass('"art_itens"')
  ) THEN
    ALTER TABLE "art_itens" ADD CONSTRAINT "art_itens_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_itens_substituido_por_art_id_fkey' AND conrelid = to_regclass('"art_itens"')
  ) THEN
    ALTER TABLE "art_itens" ADD CONSTRAINT "art_itens_substituido_por_art_id_fkey"
      FOREIGN KEY ("substituido_por_art_id") REFERENCES "arts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_envios_art_id_fkey' AND conrelid = to_regclass('"art_envios"')
  ) THEN
    ALTER TABLE "art_envios" ADD CONSTRAINT "art_envios_art_id_fkey"
      FOREIGN KEY ("art_id") REFERENCES "arts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_envios_art_item_id_fkey' AND conrelid = to_regclass('"art_envios"')
  ) THEN
    ALTER TABLE "art_envios" ADD CONSTRAINT "art_envios_art_item_id_fkey"
      FOREIGN KEY ("art_item_id") REFERENCES "art_itens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_renovacoes_art_id_fkey' AND conrelid = to_regclass('"art_renovacoes"')
  ) THEN
    ALTER TABLE "art_renovacoes" ADD CONSTRAINT "art_renovacoes_art_id_fkey"
      FOREIGN KEY ("art_id") REFERENCES "arts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'art_renovacoes_art_item_id_fkey' AND conrelid = to_regclass('"art_renovacoes"')
  ) THEN
    ALTER TABLE "art_renovacoes" ADD CONSTRAINT "art_renovacoes_art_item_id_fkey"
      FOREIGN KEY ("art_item_id") REFERENCES "art_itens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
