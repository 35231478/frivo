-- DATA DO ORÇAMENTO E NATUREZA DE OPERAÇÃO DA VENDA (23/12, comparado com o Conta Azul: linhas 318, 338 e 354 de
-- docs/financeiro/diferencas-conta-azul.csv). Entra em "orcamentos":
--
--   "data_orcamento" (DATE)             a data do orçamento ou da venda, a que a lista mostra e o período usa. Nos registros
--                                       que já existem, recebe a data da venda ou, sem ela, o dia da criação (Brasília),
--                                       que é a data que a lista usa hoje. Nos novos, o dia de hoje, e a tela deixa trocar.
--   "natureza_id"    (TEXT, vazio)      natureza de operação escolhida na venda, usada na emissão da NF-e. Vazio = como hoje
--                                       (a natureza sugerida pelo cadastro do cliente).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS, a chave
-- estrangeira só se faltar. O único UPDATE preenche a coluna NOVA e só onde ela está vazia: nenhum dado existente muda.
--
-- Não usa `prisma migrate`. Depende de prisma/sql/2027-07-05_orcamento_venda.sql (coluna "data_venda").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-07_venda_data_natureza.sql

BEGIN;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "data_orcamento" DATE;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "natureza_id" TEXT;

UPDATE "orcamentos"
   SET "data_orcamento" = COALESCE("data_venda", ("criado_em" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date)
 WHERE "data_orcamento" IS NULL;

ALTER TABLE "orcamentos" ALTER COLUMN "data_orcamento" SET DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo'::text))::date;

CREATE INDEX IF NOT EXISTS "orcamentos_empresa_id_data_orcamento_idx" ON "orcamentos"("empresa_id", "data_orcamento");
CREATE INDEX IF NOT EXISTS "orcamentos_natureza_id_idx" ON "orcamentos"("natureza_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_natureza_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_natureza_id_fkey"
      FOREIGN KEY ("natureza_id") REFERENCES "naturezas_operacao"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir (só leitura): nenhum orçamento sem data
-- SELECT count(*) AS total, count("data_orcamento") AS com_data FROM "orcamentos";
