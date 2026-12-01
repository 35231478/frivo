-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL — as OS ABERTAS dos planos de manutenção que JÁ estavam ligados a um contrato passam a levar o contrato
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mexe em dado (contrato_id de OS), então quem decide
-- rodar é o responsável, depois de olhar a prévia abaixo.
--
-- Contexto (anotações de 30/11, decisão C.2): a partir desta versão o plano ligado a um contrato passa o contrato para
-- a OS que gera, e quando o vínculo é feito/trocado/desfeito na tela do plano as OS abertas acompanham. Os planos que JÁ
-- estavam ligados antes desta versão geraram OS sem o contrato: elas só passam a levá-lo quando alguém mexer no vínculo
-- do plano — ou com este arquivo, de uma vez. O Relatório de manutenções já enxerga essas OS mesmo sem o arquivo (lê
-- pelo cronograma do plano); o que depende do contrato NA OS é o material de campo e o cancelamento das OS futuras
-- quando o contrato sai de Ativo.
--
-- A regra é a mesma da tela: só OS do plano ainda ABERTA (nem concluída nem cancelada) e SEM contrato; a OS que alguém
-- ligou à mão a um contrato não muda. Cada OS movida ganha uma linha no histórico, em nome de quem criou o plano
-- (sem esse usuário, a OS muda sem a linha). Idempotente: rodar de novo não acha mais nada.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA (só leitura): o que vai mudar
SELECT e."nome" AS empresa, p."nome" AS plano, c."numero" AS contrato, o."numero" AS os, o."status", o."previsao_conclusao"::date AS prevista
FROM "ordens_servico" o
JOIN (SELECT DISTINCT "ordem_servico_id", "pmoc_id" FROM "pmoc_execucoes" WHERE "ordem_servico_id" IS NOT NULL) x ON x."ordem_servico_id" = o."id"
JOIN "pmocs" p ON p."id" = x."pmoc_id" AND p."contrato_id" IS NOT NULL AND p."empresa_id" = o."empresa_id"
JOIN "contratos" c ON c."id" = p."contrato_id"
JOIN "empresas" e ON e."id" = o."empresa_id"
WHERE o."contrato_id" IS NULL AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
ORDER BY e."nome", p."nome", o."previsao_conclusao";

BEGIN;

CREATE TEMP TABLE "_os_do_plano" ON COMMIT DROP AS
SELECT DISTINCT ON (o."id") o."id" AS os_id, p."contrato_id", p."nome" AS plano, p."criado_por_id", c."numero" AS contrato
FROM "ordens_servico" o
JOIN "pmoc_execucoes" x ON x."ordem_servico_id" = o."id"
JOIN "pmocs" p ON p."id" = x."pmoc_id" AND p."contrato_id" IS NOT NULL AND p."empresa_id" = o."empresa_id"
JOIN "contratos" c ON c."id" = p."contrato_id"
WHERE o."contrato_id" IS NULL AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
ORDER BY o."id", p."criado_em" DESC;

UPDATE "ordens_servico" o SET "contrato_id" = t."contrato_id", "atualizado_em" = now()
FROM "_os_do_plano" t WHERE o."id" = t.os_id AND o."contrato_id" IS NULL;

INSERT INTO "os_historico" ("id", "ordem_servico_id", "usuario_id", "acao", "detalhes", "criado_em")
SELECT 'oshpmoc' || md5(t.os_id || clock_timestamp()::text), t.os_id, t."criado_por_id", 'Contrato ligado pelo plano de manutenção',
       'Plano ' || t.plano || ': a OS passou para o contrato ' || t.contrato || '.', now()
FROM "_os_do_plano" t WHERE t."criado_por_id" IS NOT NULL;

COMMIT;
