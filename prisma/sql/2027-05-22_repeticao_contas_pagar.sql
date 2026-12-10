-- REPETIÇÃO NO MÓDULO COMUM, P4 do Contas a pagar (docs/contas-pagar/p4-repeticao.md): sempre com fim, o "5/12" e a
-- repetição que leva o rateio e o código de referência.
--
--   "contas_pagar_recorrencias"."rateio"            JSONB        o rateio que cada ocorrência repete (nulo = sem rateio)
--   "contas_pagar_recorrencias"."codigo_referencia" VARCHAR(60)  o código que cada ocorrência repete
--   "contas_pagar_recorrencias"."frequencia"        TEXT         a repetição do módulo comum: DIA, SEMANA, MES ou ANO
--   "contas_pagar_recorrencias"."passo"             INTEGER      a cada quantos (dias, semanas, meses, anos)
--   "contas_pagar_recorrencias"."primeiro_vencimento" DATE       de onde a repetição conta
--   "contas_pagar"."recorrencia_numero"             INTEGER      o "5" do "5/12"
--   único ("recorrencia_id", "recorrencia_numero")               a trava do número (nulos não conflitam)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e CREATE UNIQUE INDEX IF NOT EXISTS.
-- As seis colunas são opcionais e nascem vazias. As contas e as regras que já existem não são alcançadas pelo índice
-- (número nulo) e continuam como estão (frequência nula = regra por meses, a de antes do P4); as regras sem fim seguem com o cron. Nenhum UPDATE, nenhum dado muda. Não usa
-- `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois dos SQL do P1 e do P3:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-22_repeticao_contas_pagar.sql

BEGIN;

ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "rateio" JSONB;
ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "frequencia" TEXT;
ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "passo" INTEGER;
ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "primeiro_vencimento" DATE;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "recorrencia_numero" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "contas_pagar_recorrencia_id_recorrencia_numero_key"
    ON "contas_pagar" ("recorrencia_id", "recorrencia_numero");

COMMIT;

-- Conferência (só leitura):
-- SELECT count("recorrencia_numero") AS numeradas, count(*) AS contas FROM "contas_pagar";
-- SELECT count("rateio") AS com_rateio, count(*) AS regras FROM "contas_pagar_recorrencias";
