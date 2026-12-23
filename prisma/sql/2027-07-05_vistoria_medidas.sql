-- Da vistoria ao orçamento: as medidas que o técnico tira no app (22/12).
--
--   "atividades_os"."medidas_orcamento": os ambientes medidos na vistoria (ambiente, m², BTU/h, metros de tubulação e
--   aparelhos), em JSON. O orçamento que nasce da OS já abre com eles. Vazio = nada medido (todas as atividades de hoje).
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma coluna que aceita vazio, sem
-- valor padrão e sem UPDATE. Nenhuma linha existente muda.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_vistoria_medidas.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "medidas_orcamento" JSONB;

COMMIT;
