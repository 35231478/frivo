-- CADASTROS IGUAIS AO FIELD, EQUIPES › COLABORADORES (docs/os-field/cliques-cadastros.md): DEMITIR.
--
--   "tecnicos"."data_demissao"    a data da demissão (o dia que o escritório informou ao demitir)
--   "tecnicos"."motivo_demissao"  o motivo, opcional
--
-- O colaborador demitido fica inativo (as mesmas travas do Inativar), sai da lista padrão e volta pelo filtro
-- Demitidos. Reativar um demitido é readmitir: limpa as duas colunas.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, as duas podem ficar vazias.
-- Nenhum INSERT, nenhum UPDATE: quem já estava inativo continua inativo, sem data de demissão.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-31_colaborador_demissao.sql

BEGIN;

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "data_demissao" TIMESTAMP(3);
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "motivo_demissao" TEXT;

COMMIT;
