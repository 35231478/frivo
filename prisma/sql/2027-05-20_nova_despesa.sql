-- NOVA DESPESA, P1 (docs/contas-pagar/proposta.md, Parte 1): a conta a pagar no formulário comum da Nova receita.
--
--   "contas_pagar"."data_competencia"  DATE         o dia a que a despesa pertence
--   "contas_pagar"."codigo_referencia" VARCHAR(60)  o número que identifica a conta no fornecedor (nota, pedido)
--   "contas_pagar"."lancamento_id"     TEXT         a 1ª parcela do parcelado (FK para a própria tabela, RESTRICT)
--   "contas_pagar"."parcela_numero"    INTEGER      o "2" do "2/3"
--   "contas_pagar"."parcela_total"     INTEGER      o "3" do "2/3"
--   índices ("empresa_id", "data_competencia") e ("lancamento_id")
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS e a
-- FK guardada por conrelid. As cinco colunas são opcionais e nascem vazias nas contas que já existem. Nenhum UPDATE,
-- nenhum dado muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-20_nova_despesa.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "data_competencia" DATE;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "lancamento_id" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "parcela_numero" INTEGER;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "parcela_total" INTEGER;

CREATE INDEX IF NOT EXISTS "contas_pagar_empresa_id_data_competencia_idx" ON "contas_pagar" ("empresa_id", "data_competencia");
CREATE INDEX IF NOT EXISTS "contas_pagar_lancamento_id_idx" ON "contas_pagar" ("lancamento_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_lancamento_id_fkey' AND conrelid = '"contas_pagar"'::regclass) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_lancamento_id_fkey"
      FOREIGN KEY ("lancamento_id") REFERENCES "contas_pagar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count("data_competencia") AS com_competencia, count("lancamento_id") AS parcelas, count(*) AS contas FROM "contas_pagar";
