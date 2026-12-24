-- MULTA DO VEÍCULO: a data e a hora da infração e quem estava com o veículo.
--
--   "veiculo_documentos" (tabela que já existe) ganha duas colunas, as duas opcionais:
--      "infracao_em"   a data e a hora da infração, só no documento "Multa ou outro"
--      "condutor_id"   o colaborador que estava com o veículo
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN, ADD CONSTRAINT e CREATE INDEX, quando ainda não existem.
-- Nenhum INSERT, UPDATE ou DELETE: os documentos já gravados ficam com as duas colunas vazias. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-16_multa_condutor.sql

BEGIN;

ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "infracao_em" TIMESTAMP(3);
ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "condutor_id" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'veiculo_documentos_condutor_id_fkey' AND conrelid = '"veiculo_documentos"'::regclass) THEN
    ALTER TABLE "veiculo_documentos" ADD CONSTRAINT "veiculo_documentos_condutor_id_fkey" FOREIGN KEY ("condutor_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "veiculo_documentos_condutor_id_idx" ON "veiculo_documentos"("condutor_id");

COMMIT;
