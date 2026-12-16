-- Agenda (anotação do Edione, 07/12): agendar exige horário, com uma hora sugerida configurável por empresa.
--
--   "configuracoes"."agenda_hora_padrao": a hora (HH:mm de Brasília) que o campo da hora já traz ao escolher o dia,
--   na Nova OS, no "Gerar OS" do orçamento, na criação pelo calendário e nas atividades. Padrão de fábrica 08:00.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma coluna com valor padrão.
-- As linhas existentes recebem o padrão da coluna (08:00), a mesma hora que a tela já sugeria. Nenhum UPDATE: as OS
-- antigas "sem horário" continuam como estão e aparecem no grupo "A definir horário" do calendário.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-10_agenda_hora_padrao.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "agenda_hora_padrao" TEXT NOT NULL DEFAULT '08:00';

COMMIT;
