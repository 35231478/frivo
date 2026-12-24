-- CONTATOS E MARCADORES DE QUEM É SÓ FORNECEDOR (docs/financeiro/diferencas-conta-azul.csv, linha 468): o cadastro sem a
-- etiqueta Cliente passa a ter os contatos e os marcadores no mesmo formulário. O cliente já tem os dele
-- ("contatos_cliente" e "cliente_marcador_vinculos"); os marcadores são os mesmos da OS ("os_marcadores").
--
--   "fornecedor_contatos"            os contatos (nome, cargo, telefone, WhatsApp, e-mail). Sem acesso a portal.
--   "fornecedor_marcador_vinculos"   quais marcadores estão em qual fornecedor
--
--   FKs em CASCADE: o fornecedor excluído leva os contatos e os marcadores dele.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as FKs guardadas por conname.
-- Nenhum INSERT, nenhum UPDATE: as tabelas nascem vazias e nenhum cadastro muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-14_fornecedor_contatos_marcadores.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "fornecedor_contatos" (
  "id"            TEXT          NOT NULL,
  "empresa_id"    TEXT          NOT NULL,
  "fornecedor_id" TEXT          NOT NULL,
  "nome"          TEXT          NOT NULL,
  "cargo"         TEXT,
  "tipo"          "TipoContato" NOT NULL DEFAULT 'OUTRO',
  "telefone"      TEXT,
  "whatsapp"      TEXT,
  "email"         TEXT,
  "principal"     BOOLEAN       NOT NULL DEFAULT false,
  "criado_em"     TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fornecedor_contatos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "fornecedor_contatos_fornecedor_id_idx" ON "fornecedor_contatos" ("fornecedor_id");
CREATE INDEX IF NOT EXISTS "fornecedor_contatos_empresa_id_idx" ON "fornecedor_contatos" ("empresa_id");

CREATE TABLE IF NOT EXISTS "fornecedor_marcador_vinculos" (
  "fornecedor_id" TEXT         NOT NULL,
  "marcador_id"   TEXT         NOT NULL,
  "empresa_id"    TEXT         NOT NULL,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fornecedor_marcador_vinculos_pkey" PRIMARY KEY ("fornecedor_id", "marcador_id")
);
CREATE INDEX IF NOT EXISTS "fornecedor_marcador_vinculos_marcador_id_idx" ON "fornecedor_marcador_vinculos" ("marcador_id");
CREATE INDEX IF NOT EXISTS "fornecedor_marcador_vinculos_empresa_id_idx" ON "fornecedor_marcador_vinculos" ("empresa_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fornecedor_contatos_empresa_id_fkey' AND conrelid = '"fornecedor_contatos"'::regclass) THEN
    ALTER TABLE "fornecedor_contatos" ADD CONSTRAINT "fornecedor_contatos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fornecedor_contatos_fornecedor_id_fkey' AND conrelid = '"fornecedor_contatos"'::regclass) THEN
    ALTER TABLE "fornecedor_contatos" ADD CONSTRAINT "fornecedor_contatos_fornecedor_id_fkey"
      FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fornecedor_marcador_vinculos_fornecedor_id_fkey' AND conrelid = '"fornecedor_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "fornecedor_marcador_vinculos" ADD CONSTRAINT "fornecedor_marcador_vinculos_fornecedor_id_fkey"
      FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fornecedor_marcador_vinculos_marcador_id_fkey' AND conrelid = '"fornecedor_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "fornecedor_marcador_vinculos" ADD CONSTRAINT "fornecedor_marcador_vinculos_marcador_id_fkey"
      FOREIGN KEY ("marcador_id") REFERENCES "os_marcadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fornecedor_marcador_vinculos_empresa_id_fkey' AND conrelid = '"fornecedor_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "fornecedor_marcador_vinculos" ADD CONSTRAINT "fornecedor_marcador_vinculos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT (SELECT count(*) FROM "fornecedor_contatos") AS contatos, (SELECT count(*) FROM "fornecedor_marcador_vinculos") AS marcadores;
