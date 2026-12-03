-- CALENDÁRIO — a gaveta da OS/visita (anotações de 01/12): a visita "sem horário".
--
--   "atividades_os"."sem_horario": a visita tem só o DIA. Os geradores (cronograma do PMOC, OS da obra) gravam o
--     meio-dia de Brasília (15:00 UTC) só para ter um instante; com a coluna ligada, o calendário, a lista do dia e o
--     app do técnico mostram "sem horário" em vez de "12:00". Quem escolhe uma hora (a gaveta do calendário, o painel de
--     Atividades) desliga. Nenhum horário é inventado: a sugestão de horário da gaveta só vale quando a pessoa clica e
--     salva.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, booleana com padrão false — toda
-- linha existente fica com false, que é o comportamento de sempre (a hora gravada aparece). Nenhuma tabela nova, nenhum
-- enum, nenhum índice, nenhum UPDATE. Não usa `prisma migrate`.
--
-- Marcar as visitas do PMOC que JÁ existem como "sem horário" é mexer em dado: fica no arquivo OPCIONAL
-- docs/sql-opcional/atividades-pmoc-sem-horario.sql (com a prévia), para o responsável decidir.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), DEPOIS de 2027-03-28_metros_de_linha.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-31_calendario_gaveta.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "sem_horario" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
