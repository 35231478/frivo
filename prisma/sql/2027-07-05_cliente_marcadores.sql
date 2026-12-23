-- MARCADORES NO CLIENTE (docs/os-field/diferencas-field.csv, linha 137): os mesmos marcadores da OS e do orçamento
-- ("os_marcadores"), agora também no cadastro do cliente, com filtro em Clientes, em OS e em Orçamentos.
--
--   "cliente_marcador_vinculos"   quais marcadores estão em qual cliente
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as FKs guardadas por conname.
-- Nenhum INSERT, nenhum UPDATE: nenhum cliente muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_cliente_marcadores.sql
-- Em seguida: 2027-07-05_cliente_marcadores_preencher.sql (traz as etiquetas em texto que já existem no cliente).

BEGIN;

CREATE TABLE IF NOT EXISTS "cliente_marcador_vinculos" (
  "cliente_id"  TEXT         NOT NULL,
  "marcador_id" TEXT         NOT NULL,
  "empresa_id"  TEXT         NOT NULL,
  "criado_em"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cliente_marcador_vinculos_pkey" PRIMARY KEY ("cliente_id", "marcador_id")
);
CREATE INDEX IF NOT EXISTS "cliente_marcador_vinculos_marcador_id_idx" ON "cliente_marcador_vinculos" ("marcador_id");
CREATE INDEX IF NOT EXISTS "cliente_marcador_vinculos_empresa_id_idx" ON "cliente_marcador_vinculos" ("empresa_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cliente_marcador_vinculos_cliente_id_fkey' AND conrelid = '"cliente_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "cliente_marcador_vinculos" ADD CONSTRAINT "cliente_marcador_vinculos_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cliente_marcador_vinculos_marcador_id_fkey' AND conrelid = '"cliente_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "cliente_marcador_vinculos" ADD CONSTRAINT "cliente_marcador_vinculos_marcador_id_fkey"
      FOREIGN KEY ("marcador_id") REFERENCES "os_marcadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cliente_marcador_vinculos_empresa_id_fkey' AND conrelid = '"cliente_marcador_vinculos"'::regclass) THEN
    ALTER TABLE "cliente_marcador_vinculos" ADD CONSTRAINT "cliente_marcador_vinculos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count(*) AS vinculos FROM "cliente_marcador_vinculos";
