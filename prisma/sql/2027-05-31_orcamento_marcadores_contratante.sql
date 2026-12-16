-- ORÇAMENTOS IGUAL AO FIELD, PARTE 18e (docs/os-field/cliques-orcamentos.md): OS CHIPS "MARCADORES" E "CONTRATANTE"
-- DA LISTA.
--
--   "orcamentos"."contratante_id"       o Contratante: o cliente cadastrado que contrata (e paga) o serviço feito em
--                                       outro cliente (administradora, construtora, rede). Vazio = o próprio cliente
--   "orcamento_marcador_vinculos"       quais marcadores (os mesmos da OS, "os_marcadores") estão em qual orçamento.
--                                       As "Etiquetas" do Field: no Frivo, Etiqueta é o adesivo com QR
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e as
-- FKs guardadas por conname. Nenhum INSERT, nenhum UPDATE: nenhum orçamento muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-31_orcamento_marcadores_contratante.sql

BEGIN;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "contratante_id" TEXT;
CREATE INDEX IF NOT EXISTS "orcamentos_contratante_id_idx" ON "orcamentos" ("contratante_id");

CREATE TABLE IF NOT EXISTS "orcamento_marcador_vinculos" (
  "orcamento_id" TEXT         NOT NULL,
  "marcador_id"  TEXT         NOT NULL,
  "empresa_id"   TEXT         NOT NULL,
  "criado_em"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "orcamento_marcador_vinculos_pkey" PRIMARY KEY ("orcamento_id", "marcador_id")
);
CREATE INDEX IF NOT EXISTS "orcamento_marcador_vinculos_marcador_id_idx" ON "orcamento_marcador_vinculos" ("marcador_id");
CREATE INDEX IF NOT EXISTS "orcamento_marcador_vinculos_empresa_id_idx" ON "orcamento_marcador_vinculos" ("empresa_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_contratante_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_contratante_id_fkey"
      FOREIGN KEY ("contratante_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_marcador_vinculos_orcamento_id_fkey' AND conrelid = '"orcamento_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "orcamento_marcador_vinculos" ADD CONSTRAINT "orcamento_marcador_vinculos_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_marcador_vinculos_marcador_id_fkey' AND conrelid = '"orcamento_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "orcamento_marcador_vinculos" ADD CONSTRAINT "orcamento_marcador_vinculos_marcador_id_fkey"
      FOREIGN KEY ("marcador_id") REFERENCES "os_marcadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_marcador_vinculos_empresa_id_fkey' AND conrelid = '"orcamento_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "orcamento_marcador_vinculos" ADD CONSTRAINT "orcamento_marcador_vinculos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count("contratante_id") AS com_contratante, (SELECT count(*) FROM "orcamento_marcador_vinculos") AS marcadores FROM "orcamentos";
