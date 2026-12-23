-- Reembolso de despesa de campo: a competência das contas de reembolso que JÁ existem
-- (UPDATE, separado; OPCIONAL: sem ele, os reembolsos antigos seguem na DRE pelo vencimento, como hoje).
-- Não há SQL aditivo nesta mudança: a coluna "data_competencia" já existe. Idempotente: só mexe onde ela está vazia.
--
-- Ordem (cada passo é um comando):
--   1. Conferência (no fim deste arquivo): quantas contas e quanto mudam de mês na DRE. Levar ao dono.
--   2. O UPDATE abaixo (BEGIN ... COMMIT).
--   3. Conferência de novo: "sem_competencia" vai a 0.
--
-- O que faz: a conta a pagar de reembolso ("reembolso_tipo" preenchido) sem competência recebe o dia da despesa
-- aprovada mais recente ligada a ela, o mesmo que o Frivo grava nos reembolsos novos. Não muda valor, vencimento,
-- pagamento nem saldo: só o mês em que a conta aparece na DRE e na relação pela competência. Só roda com OK do Edione.

BEGIN;

UPDATE "contas_pagar" cp SET "data_competencia" = x.dia
FROM (
  SELECT d."reembolso_conta_id" AS conta_id, max(d."data") AS dia
  FROM "despesas_campo" d
  WHERE d."reembolso_conta_id" IS NOT NULL AND d."status" = 'APROVADA'
  GROUP BY d."reembolso_conta_id"
) x
WHERE cp.id = x.conta_id AND cp."reembolso_tipo" IS NOT NULL AND cp."data_competencia" IS NULL;

COMMIT;

-- Conferência: por empresa, quantas contas de reembolso estão sem competência, quanto somam e quantas mudariam de
-- mês na DRE (o mês da despesa é diferente do mês do vencimento).
-- SELECT cp."empresa_id",
--   count(*) AS sem_competencia,
--   sum(cp."valor_total") AS valor,
--   count(*) FILTER (WHERE date_trunc('month', x.dia) <> date_trunc('month', cp."data_vencimento")) AS mudam_de_mes
-- FROM "contas_pagar" cp
-- JOIN (SELECT "reembolso_conta_id" AS conta_id, max("data") AS dia FROM "despesas_campo"
--       WHERE "reembolso_conta_id" IS NOT NULL AND "status" = 'APROVADA' GROUP BY 1) x ON x.conta_id = cp.id
-- WHERE cp."reembolso_tipo" IS NOT NULL AND cp."data_competencia" IS NULL
-- GROUP BY cp."empresa_id";
