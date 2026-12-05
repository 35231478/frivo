-- R1 (Teste de campo 05/12): "Executado por" no fim do relatório, com a assinatura do técnico.
--
--   "tecnicos" (tabela existente) ganha três colunas NOVAS, todas vazias:
--     - "assinatura_url":   a assinatura (PNG recortado, data URL) quando o armazenamento de arquivos está desligado;
--     - "assinatura_chave": a chave do PNG no armazenamento (tipo "assinatura-tecnico") quando ele está ligado;
--     - "assinatura_em":    quando a assinatura atual foi gravada (o banco preenche, pelo gatilho abaixo).
--     Quem grava: a ficha do colaborador no escritório e o Perfil do app do técnico, no MESMO campo.
--
--   "tecnico_assinaturas" (tabela NOVA): o histórico, só de inserção. Cada troca (ou remoção: url e chave vazias)
--     vira uma linha. O relatório usa a linha mais recente com criado_em <= a conclusão da atividade: trocar a
--     assinatura depois não muda relatório antigo, e relatório concluído antes de existir assinatura sai sem ela.
--
--   Gatilhos em "tecnicos" (só quando assinatura_url ou assinatura_chave aparecem no INSERT/UPDATE):
--     - ANTES: se a assinatura mudou, assinatura_em = agora (UTC, relógio do banco);
--     - DEPOIS: se a assinatura mudou, insere a linha no histórico com o mesmo instante.
--     Assim o histórico existe seja quem for que gravar (escritório, app, SQL), sem tocar no código da conclusão.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Nenhum dado existente muda: as colunas novas nascem vazias e o histórico nasce vazio.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_tecnico_assinatura.sql

BEGIN;

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "assinatura_url" TEXT;
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "assinatura_chave" TEXT;
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "assinatura_em" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "tecnico_assinaturas" (
  "id"         TEXT         NOT NULL DEFAULT (gen_random_uuid())::text,
  "empresa_id" TEXT         NOT NULL,
  "tecnico_id" TEXT         NOT NULL,
  "url"        TEXT,
  "chave"      TEXT,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tecnico_assinaturas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tecnico_assinaturas_tecnico_id_fkey" FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "tecnico_assinaturas_tecnico_id_criado_em_idx" ON "tecnico_assinaturas"("tecnico_id", "criado_em");
CREATE INDEX IF NOT EXISTS "tecnico_assinaturas_empresa_id_idx" ON "tecnico_assinaturas"("empresa_id");

-- ANTES: a assinatura mudou → assinatura_em = agora (o mesmo instante vai para o histórico)
CREATE OR REPLACE FUNCTION "tecnico_assinatura_marcar"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."assinatura_url" IS NOT DISTINCT FROM OLD."assinatura_url"
     AND NEW."assinatura_chave" IS NOT DISTINCT FROM OLD."assinatura_chave" THEN
    NEW."assinatura_em" := OLD."assinatura_em";
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW."assinatura_url" IS NULL AND NEW."assinatura_chave" IS NULL THEN
    RETURN NEW;
  END IF;
  NEW."assinatura_em" := timezone('UTC', clock_timestamp());
  RETURN NEW;
END
$$;

-- DEPOIS: a assinatura mudou → uma linha no histórico (a linha de "tecnicos" já existe: a chave estrangeira vale)
CREATE OR REPLACE FUNCTION "tecnico_assinatura_historico"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."assinatura_url" IS NOT DISTINCT FROM OLD."assinatura_url"
     AND NEW."assinatura_chave" IS NOT DISTINCT FROM OLD."assinatura_chave" THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' AND NEW."assinatura_url" IS NULL AND NEW."assinatura_chave" IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO "tecnico_assinaturas" ("empresa_id", "tecnico_id", "url", "chave", "criado_em")
  VALUES (NEW."empresa_id", NEW."id", NEW."assinatura_url", NEW."assinatura_chave", COALESCE(NEW."assinatura_em", timezone('UTC', clock_timestamp())));
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS "tecnicos_assinatura_marcar" ON "tecnicos";
CREATE TRIGGER "tecnicos_assinatura_marcar"
  BEFORE INSERT OR UPDATE OF "assinatura_url", "assinatura_chave" ON "tecnicos"
  FOR EACH ROW EXECUTE FUNCTION "tecnico_assinatura_marcar"();

DROP TRIGGER IF EXISTS "tecnicos_assinatura_historico" ON "tecnicos";
CREATE TRIGGER "tecnicos_assinatura_historico"
  AFTER INSERT OR UPDATE OF "assinatura_url", "assinatura_chave" ON "tecnicos"
  FOR EACH ROW EXECUTE FUNCTION "tecnico_assinatura_historico"();

COMMIT;
