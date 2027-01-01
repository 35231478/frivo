-- HORAS DA OS REABERTA QUE TERMINA COMO NÃO CONCLUÍDA (decisão de 01/01): continuam no custo da obra e na Margem.
--
-- Ao sair como "Não concluída", a visita volta para a Agenda sem data e sem início, e as horas já feitas sumiam do custo.
-- Agora a própria pausa do impedimento guarda o que foi trabalhado até ela:
--   "atividade_pausas"."trabalho_desde"       o início da visita (o fim é o início da pausa)
--   "atividade_pausas"."trabalho_tecnico_ids" quem trabalhou
--
-- Vazio nas pausas que já existem: nada muda no custo de hoje. Só é gravado na visita reaberta que termina sem concluir.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN / CREATE INDEX IF NOT EXISTS. Nenhum INSERT, UPDATE
-- ou DELETE; nenhum dado existente é lido ou alterado.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-28_horas_nao_concluidas.sql

BEGIN;

ALTER TABLE "atividade_pausas" ADD COLUMN IF NOT EXISTS "trabalho_desde" TIMESTAMP(3);
ALTER TABLE "atividade_pausas" ADD COLUMN IF NOT EXISTS "trabalho_tecnico_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "atividade_pausas_empresa_id_trabalho_desde_idx" ON "atividade_pausas" ("empresa_id", "trabalho_desde");

COMMIT;
