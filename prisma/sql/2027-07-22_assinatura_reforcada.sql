-- ASSINATURA REFORÇADA da admissão digital e dos documentos do colaborador.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Aplicar ANTES de publicar o código.
--
--  1. admissao_config.assinatura_reforcada (BOOLEAN, padrão false) e representante_nome / representante_cargo: a chave por
--     empresa e quem assina por ela. Toda empresa que já usa fica com a chave DESLIGADA, e nada muda para ela.
--  2. documento_emitidos.link_token / link_expira_em / link_criado_em / link_criado_por_id: a assinatura à distância. NULAS =
--     sem link (como hoje).
--  3. assinatura_provas (NOVA): a prova da assinatura reforçada, uma linha por admissão ou por documento gerado (texto
--     congelado, SHA-256, assinatura desenhada, localização e representante). Papel assinado antes não ganha linha.
--  4. assinatura_vistos (NOVA): a hora do visto de cada parte do texto (cláusula ou anexo).
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhuma opção é ligada em empresa nenhuma.

ALTER TABLE "admissao_config" ADD COLUMN IF NOT EXISTS "assinatura_reforcada" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "admissao_config" ADD COLUMN IF NOT EXISTS "representante_nome" TEXT;
ALTER TABLE "admissao_config" ADD COLUMN IF NOT EXISTS "representante_cargo" TEXT;

ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "link_token" TEXT;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "link_expira_em" TIMESTAMP(3);
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "link_criado_em" TIMESTAMP(3);
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "link_criado_por_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "documento_emitidos_link_token_key" ON "documento_emitidos" ("link_token");

CREATE TABLE IF NOT EXISTS "assinatura_provas" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "admissao_id" TEXT,
  "documento_emitido_id" TEXT,
  "canal" TEXT,
  "assinada_em" TIMESTAMP(3),
  "texto" TEXT,
  "hash" TEXT,
  "desenho" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "precisao" DOUBLE PRECISION,
  "localizacao_em" TIMESTAMP(3),
  "representante_nome" TEXT,
  "representante_cargo" TEXT,
  "representante_em" TIMESTAMP(3),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assinatura_provas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "assinatura_provas_admissao_id_key" ON "assinatura_provas" ("admissao_id");
CREATE UNIQUE INDEX IF NOT EXISTS "assinatura_provas_documento_emitido_id_key" ON "assinatura_provas" ("documento_emitido_id");
CREATE INDEX IF NOT EXISTS "assinatura_provas_empresa_id_idx" ON "assinatura_provas" ("empresa_id");

CREATE TABLE IF NOT EXISTS "assinatura_vistos" (
  "id" TEXT NOT NULL,
  "prova_id" TEXT NOT NULL,
  "ordem" INTEGER NOT NULL,
  "titulo" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assinatura_vistos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "assinatura_vistos_prova_id_ordem_hash_key" ON "assinatura_vistos" ("prova_id", "ordem", "hash");

-- As chaves estrangeiras: a guarda olha a TABELA (conrelid), porque nome de constraint não é único no banco
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_emitidos_link_criado_por_id_fkey' AND conrelid = '"documento_emitidos"'::regclass) THEN
    ALTER TABLE "documento_emitidos" ADD CONSTRAINT "documento_emitidos_link_criado_por_id_fkey"
      FOREIGN KEY ("link_criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinatura_provas_empresa_id_fkey' AND conrelid = '"assinatura_provas"'::regclass) THEN
    ALTER TABLE "assinatura_provas" ADD CONSTRAINT "assinatura_provas_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinatura_provas_admissao_id_fkey' AND conrelid = '"assinatura_provas"'::regclass) THEN
    ALTER TABLE "assinatura_provas" ADD CONSTRAINT "assinatura_provas_admissao_id_fkey"
      FOREIGN KEY ("admissao_id") REFERENCES "admissoes" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinatura_provas_documento_emitido_id_fkey' AND conrelid = '"assinatura_provas"'::regclass) THEN
    ALTER TABLE "assinatura_provas" ADD CONSTRAINT "assinatura_provas_documento_emitido_id_fkey"
      FOREIGN KEY ("documento_emitido_id") REFERENCES "documento_emitidos" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assinatura_vistos_prova_id_fkey' AND conrelid = '"assinatura_vistos"'::regclass) THEN
    ALTER TABLE "assinatura_vistos" ADD CONSTRAINT "assinatura_vistos_prova_id_fkey"
      FOREIGN KEY ("prova_id") REFERENCES "assinatura_provas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
