-- Notificações do colaborador DEFINIDAS PELA GESTÃO (Equipes › App do colaborador): por aviso do app do técnico,
-- "Obrigatório", "Opcional" ou "Desligado".
--
--   "configuracoes"."app_push_regras" (coluna nova, JSONB, nula): { "OS_NOVA": "OBRIGATORIO", … }.
--   NULA = o padrão do código (lib/push/regras-app › REGRAS_PADRAO): Nova OS, OS reagendada, OS cancelada, Atividade
--   esquecida e Mensagem do chat obrigatórios; Ressalva/nota baixa no aceite e Despesas de campo opcionais. Por isso
--   as empresas existentes recebem o padrão SEM nenhum UPDATE: a coluna nasce nula e o código completa.
--
-- Aditivo e idempotente (pode rodar mais de uma vez): só uma coluna nova, nula. Nada existente é alterado.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-02-23_app_push_regras.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_push_regras" JSONB;

COMMIT;
