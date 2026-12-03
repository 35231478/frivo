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
--
-- SÓ UMA EMPRESA: aprovado pelo dono (03/12) apenas para a empresa de id 'cmpod9ukd0000txjc8guqpuuf'. Todo comando
-- abaixo (prévias e alteração) tem o filtro "empresa_id = 'cmpod9ukd0000txjc8guqpuuf'" (na OS e na visita); as outras
-- empresas não são tocadas. Rode primeiro a PRÉVIA 1 (quantas linhas o UPDATE atinge) e confira antes do BEGIN.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA 1 (só leitura): quantas linhas o UPDATE atinge, só na empresa aprovada
SELECT 'atividades_os: visitas marcadas como sem horário (UPDATE)' AS passo, count(*) AS linhas
FROM "atividades_os" a
JOIN "ordens_servico" o ON o."id" = a."ordem_servico_id"
WHERE true
  AND o."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id");

-- PRÉVIA 2 (só leitura): quais são (confira se alguma foi marcada de propósito ao meio-dia)
SELECT o."numero" AS os, a."titulo", a."status", a."data_agendada"
FROM "atividades_os" a
JOIN "ordens_servico" o ON o."id" = a."ordem_servico_id"
WHERE true
  AND o."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id")
ORDER BY a."data_agendada", o."numero";

BEGIN;

UPDATE "atividades_os" a SET "sem_horario" = true, "atualizado_em" = now()
FROM "ordens_servico" o
WHERE o."id" = a."ordem_servico_id"
  AND o."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND a."sem_horario" = false
  AND a."data_agendada" IS NOT NULL
  AND a."data_agendada"::time = TIME '15:00:00'
  AND a."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
  AND EXISTS (SELECT 1 FROM "pmoc_execucoes" x WHERE x."ordem_servico_id" = o."id");

COMMIT;
