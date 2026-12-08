-- QA-56: o checklist diário do veículo cobra só a partir do dia em que a regra foi ligada.
--
-- O que faz: uma coluna nova em "configuracoes", "checklist_diario_desde" (DATE, aceita vazio). O sistema grava nela o
-- dia (Brasília) em que alguém liga o "Checklist obrigatório no app"; o histórico (Veículos › Checklist › Diário) não
-- mostra "Sem registro" antes desse dia. Vazio = sem limite, como hoje: a empresa que já tinha a regra ligada continua
-- vendo o histórico igual até desligar e ligar de novo.
--
-- Aditivo: só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE. Rodar de novo não muda nada.
--
-- Conferência DEPOIS:
--   SELECT data_type, is_nullable FROM information_schema.columns
--    WHERE table_name = 'configuracoes' AND column_name = 'checklist_diario_desde';   -- date | YES
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-05_checklist_diario_desde.sql

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "checklist_diario_desde" DATE;
