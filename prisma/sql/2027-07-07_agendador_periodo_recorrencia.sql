-- Agendador de relatórios: período por relatório, recorrência completa e mensagem do e-mail.
-- SÓ ADITIVO: colunas novas em agendamentos_relatorio. Não altera nenhum dado: o agendamento que já existe segue igual
-- (sem itens, leva o período da frequência; intervalo 1; sem início).
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Aplicar ANTES do deploy deste PR.
BEGIN;

ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "itens" JSONB;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "intervalo" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "dias_semana" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "modo_mes" TEXT;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "semana_mes" INTEGER;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "mes_ano" INTEGER;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "inicio" DATE;
ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS "mensagem" TEXT;

COMMIT;
