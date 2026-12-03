-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL — as visitas ABERTAS geradas pelo cronograma do PMOC passam a aparecer como "sem horário"
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mexe em dado (atividades_os.sem_horario), então quem
-- decide rodar é o responsável, depois de olhar a prévia abaixo. Depende de prisma/sql/2027-03-31_calendario_gaveta.sql
-- (a coluna precisa existir).
--
-- Contexto (anotações de 01/12, calendário): o cronograma do PMOC grava a visita ao MEIO-DIA de Brasília (15:00 UTC) só
-- para ter um instante; o calendário mostrava "12:00" como se fosse hora combinada. A partir desta versão as visitas
-- NOVAS do cronograma nascem com sem_horario = true. As que já existem continuam mostrando "12:00" até alguém escolher a
-- hora — ou até este arquivo, de uma vez.
--
-- A regra: só a atividade de uma OS gerada pelo PMOC (pmoc_execucoes.ordem_servico_id), ainda ABERTA (nem concluída
-- nem cancelada, a atividade e a OS), com a data agendada EXATAMENTE às 15:00:00 UTC (o meio-dia do gerador). A que
-- alguém remarcou para outra hora não muda; a que alguém marcou de propósito ao meio-dia também ficaria "sem horário"
-- (não há como distinguir) — por isso a prévia mostra cada uma. A coluna é "timestamp" sem fuso, gravada em UTC (o
-- padrão do Prisma): o ::time lê a hora UTC direto. Idempotente: rodar de novo não acha mais nada.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA (só leitura): quantas e quais vão mudar
SELECT e."nome" AS empresa, o."numero" AS os, a."titulo", a."status", a."data_agendada"
FROM "atividades_os" a
JOIN "ordens_servico" o ON o."id" = a."ordem_servico_id"
JOIN "empresas" e ON e."id" = o."empresa_id"
WHERE a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id")
ORDER BY e."nome", a."data_agendada";

SELECT count(*) AS visitas_a_marcar
FROM "atividades_os" a
JOIN "ordens_servico" o ON o."id" = a."ordem_servico_id"
WHERE a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id");

BEGIN;

UPDATE "atividades_os" a SET "sem_horario" = true, "atualizado_em" = now()
FROM "ordens_servico" o
WHERE o."id" = a."ordem_servico_id"
  AND a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id");

COMMIT;
