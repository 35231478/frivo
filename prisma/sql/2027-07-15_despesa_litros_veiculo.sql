-- DESPESA DE CAMPO: os litros do abastecimento e o veículo da despesa.
--
--   "despesas_campo" (tabela que já existe) ganha duas colunas, as duas opcionais:
--      "litros"       os litros do cupom, só na categoria Combustível
--      "veiculo_id"   o veículo da despesa (combustível, pedágio e estacionamento)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN, ADD CONSTRAINT e CREATE INDEX, quando ainda não existem.
-- Nenhum INSERT, UPDATE ou DELETE: as despesas já lançadas ficam com as duas colunas vazias. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-15_despesa_litros_veiculo.sql

BEGIN;

ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "litros" DECIMAL(8,3);
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "veiculo_id" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'despesas_campo_veiculo_id_fkey' AND conrelid = '"despesas_campo"'::regclass) THEN
    ALTER TABLE "despesas_campo" ADD CONSTRAINT "despesas_campo_veiculo_id_fkey" FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "despesas_campo_veiculo_id_idx" ON "despesas_campo"("veiculo_id");

COMMIT;
