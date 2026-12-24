-- FERIADOS da empresa (Configurações › Feriados): municipais, estaduais e recesso. Os nacionais já estão no sistema.
--
--   "feriados" (nova)   nome, data, se repete todo ano e situação
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FK guardada por conrelid.
-- Nenhum INSERT, UPDATE ou DELETE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção: os prazos de atendimento leem esta tabela.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-13_feriados.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "feriados" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "todo_ano" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feriados_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "feriados_empresa_id_data_key" ON "feriados" ("empresa_id", "data");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feriados_empresa_id_fkey' AND conrelid = '"feriados"'::regclass) THEN
    ALTER TABLE "feriados" ADD CONSTRAINT "feriados_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
