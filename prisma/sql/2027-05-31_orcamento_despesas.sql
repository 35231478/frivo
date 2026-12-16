-- ORÇAMENTOS IGUAL AO FIELD, PARTE 18c (docs/os-field/cliques-orcamentos.md): A ABA ITENS EM PRODUTOS, SERVIÇOS E
-- DESPESAS.
--
--   "orcamento_despesas"              as despesas do orçamento (deslocamento, estadia, alimentação, pedágio...):
--                                     descrição, quantidade, valor unitário, total, observação e ordem
--   "orcamentos"."total_despesas"     a soma das despesas (já dentro do "total_geral")
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS e a
-- FK guardada por conname. Nenhum INSERT, nenhum UPDATE: os orçamentos de antes ficam com zero despesa e o mesmo
-- total. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-31_orcamento_despesas.sql

BEGIN;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "total_despesas" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "orcamento_despesas" (
  "id"             TEXT          NOT NULL,
  "orcamento_id"   TEXT          NOT NULL,
  "descricao"      TEXT          NOT NULL,
  "quantidade"     DECIMAL(10,2) NOT NULL DEFAULT 1,
  "valor_unitario" DECIMAL(12,2) NOT NULL,
  "valor_total"    DECIMAL(12,2) NOT NULL,
  "observacao"     TEXT,
  "ordem"          INTEGER       NOT NULL DEFAULT 0,
  "criado_em"      TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "orcamento_despesas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "orcamento_despesas_orcamento_id_idx" ON "orcamento_despesas" ("orcamento_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_despesas_orcamento_id_fkey' AND conrelid = '"orcamento_despesas"'::regclass) THEN
    ALTER TABLE "orcamento_despesas" ADD CONSTRAINT "orcamento_despesas_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count(*) AS despesas, (SELECT count(*) FROM "orcamentos" WHERE "total_despesas" <> 0) AS orcamentos_com_despesa FROM "orcamento_despesas";
