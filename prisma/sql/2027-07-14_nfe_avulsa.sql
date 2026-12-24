-- NF-e de COMPRA e de REMESSA avulsas (só homologação do PlugNotas; apagadas para as empresas).
--
--   "notas_fiscais_produto"
--      "fornecedor_id"  o fornecedor da nota, quando ela não é de um cliente; vazio nas que já existem
--      "cliente_id"     deixa de ser obrigatório: a nota de um fornecedor que não é cliente não tem cliente
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): uma coluna nova, o índice e a ligação dela, e uma regra RELAXADA.
-- Nenhum INSERT, UPDATE ou DELETE: nenhuma nota muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-14_nfe_avulsa.sql

BEGIN;

ALTER TABLE "notas_fiscais_produto" ADD COLUMN IF NOT EXISTS "fornecedor_id" TEXT;
ALTER TABLE "notas_fiscais_produto" ALTER COLUMN "cliente_id" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "notas_fiscais_produto_fornecedor_id_idx" ON "notas_fiscais_produto" ("fornecedor_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_produto_fornecedor_id_fkey' AND conrelid = '"notas_fiscais_produto"'::regclass) THEN
    ALTER TABLE "notas_fiscais_produto"
      ADD CONSTRAINT "notas_fiscais_produto_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
