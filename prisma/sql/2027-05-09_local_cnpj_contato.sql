-- Locais do cliente (anotação do Edione, 07/12): CNPJ com consulta e contato responsável por local.
--
--   "unidades"."cnpj", "razao_social", "nome_fantasia": o CNPJ do local (filial). A consulta preenche a razão social,
--   a fantasia e o endereço que estiver vazio; o nome dado ao local não muda. Tudo opcional, sem valor padrão.
--   "unidades"."contato_responsavel_id": o contato do cliente responsável pelo local. Apagar o contato deixa o campo
--   vazio (ON DELETE SET NULL); nenhum local é apagado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): quatro colunas que aceitam nulo,
-- e uma chave estrangeira. Nada existente é removido nem alterado; nenhum UPDATE.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-09_local_cnpj_contato.sql

BEGIN;

ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "cnpj" TEXT;
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "razao_social" TEXT;
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "nome_fantasia" TEXT;
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "contato_responsavel_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'unidades_contato_responsavel_id_fkey' AND conrelid = to_regclass('"unidades"')
  ) THEN
    ALTER TABLE "unidades" ADD CONSTRAINT "unidades_contato_responsavel_id_fkey"
      FOREIGN KEY ("contato_responsavel_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
