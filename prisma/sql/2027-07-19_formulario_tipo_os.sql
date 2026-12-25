-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- Formulário vinculado ao tipo de OS: respondido uma vez por atividade, sem equipamento.
--
--  - formulario_vinculos.obrigatorio_iniciar: o formulário trava o início da atividade (os outros dois já existem).
--  - atividade_respostas.respondido_em / respondido_por_id: quando e quem respondeu (usuário). Vazios no que já existe.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, UPDATE ou DELETE.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-19_formulario_tipo_os.sql
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE "formulario_vinculos" ADD COLUMN IF NOT EXISTS "obrigatorio_iniciar" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "atividade_respostas" ADD COLUMN IF NOT EXISTS "respondido_em" TIMESTAMP(3);
ALTER TABLE "atividade_respostas" ADD COLUMN IF NOT EXISTS "respondido_por_id" TEXT;

COMMIT;
