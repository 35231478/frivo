-- FROTA, FR 4 (decisão do Edione, 18/12): a "Frequência" do modelo de checklist de veículo passa a valer. A empresa
-- define de quanto em quanto tempo o colaborador responde: diário, semanal, quinzenal ou mensal. O enum já tinha
-- DIARIO, SEMANAL e MENSAL; entra QUINZENAL (dias 1 a 15 e 16 ao fim do mês).
--
--   enum "FrequenciaChecklist" + 'QUINZENAL' (entre SEMANAL e MENSAL)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: os
-- modelos de hoje continuam com a frequência que já têm (o padrão é DIARIO, que é o comportamento de hoje).
-- Sem BEGIN/COMMIT: o valor novo do enum só pode ser usado depois de gravado. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-17_checklist_frequencia_quinzenal.sql

ALTER TYPE "FrequenciaChecklist" ADD VALUE IF NOT EXISTS 'QUINZENAL' AFTER 'SEMANAL';
