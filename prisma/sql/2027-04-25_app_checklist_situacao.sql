-- SEGUNDA RODADA DO APP, item 9 (A22 + A33): checklist e situação do equipamento no app do técnico.
--
--   Três colunas novas, em tabelas que já existem:
--     - "configuracoes"."app_situacao_equipamento" (JSONB, vazia): como a empresa usa a Situação no app
--       ({ "situacao": OBRIGATORIA | OPCIONAL | DESLIGADA, "fotoProblema": OPCIONAL | OBRIGATORIA }; hoje pela API).
--       Vazia = o padrão de fábrica do código (lib/tecnico/situacao-equipamento › REGRAS_SITUACAO_PADRAO: situação
--       obrigatória, foto do problema opcional com um lembrete). As empresas que já existem ficam vazias.
--     - "atividade_equipamentos"."situacao_audio_url" (TEXT, vazia): o "O que está acontecendo" em áudio (data URL,
--       como o áudio do checklist). O texto continua em "necessidade". Os vínculos que já existem ficam sem áudio.
--     - "fotos_atendimento"."problema" (BOOLEAN NOT NULL DEFAULT false): a "Foto do problema" da situação. As fotos que
--       já existem ficam false pelo DEFAULT (o PostgreSQL 11+ não reescreve a tabela para isso); nenhuma muda de grupo.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE,
-- nenhum INSERT, nenhum enum, nenhuma tabela nova, nenhuma chave. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-25_app_checklist_situacao.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_situacao_equipamento" JSONB;

ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "situacao_audio_url" TEXT;

ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "problema" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
