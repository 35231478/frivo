-- Contas a pagar: liga os pagamentos que JÁ existem à conta bancária, pelo texto digitado em "Banco utilizado"
-- (UPDATE, separado do aditivo; OPCIONAL: sem ele, os pagamentos antigos só ficam sem conta).
-- Rodar DEPOIS de 2027-05-16_contas_pagar_conta_bancaria.sql. Idempotente: só mexe onde a conta ainda está vazia.
--
-- Ordem (cada passo é um comando):
--   1. Conferência A (no fim deste arquivo): quantos pagamentos acham a conta e quantos ficam sem. Levar ao dono.
--   2. Conferência B: os textos que não acham conta, com a quantidade, para o dono decidir (renomear a conta ou deixar).
--   3. O UPDATE abaixo (BEGIN ... COMMIT).
--   4. Conferência A de novo: "acham" vai a 0.
--
-- O que faz: "pagamentos_conta_pagar"."conta_bancaria_id" recebe a conta bancária da MESMA empresa da conta a pagar
-- cujo nome (ou o nome do banco) é igual ao texto do pagamento, sem diferença de maiúsculas e espaços nas pontas. Só
-- quando UMA conta casa; duas ou nenhuma, fica vazio. Pagamentos estornados também são ligados (o estorno não entra
-- no saldo de qualquer jeito).
-- Efeito no saldo das contas bancárias: os pagamentos ligados saem do "(Em branco)" e passam a sair do saldo da
-- conta, a partir da data do saldo inicial dela (o que é anterior a ela não conta). Não muda o texto, o valor nem a
-- conta a pagar. Só roda com OK do Edione.

BEGIN;

UPDATE "pagamentos_conta_pagar" p SET "conta_bancaria_id" = x.conta_id
FROM (
  SELECT p2.id AS pagamento_id,
    (SELECT min(c.id) FROM "contas_bancarias" c
      WHERE c."empresa_id" = cp."empresa_id"
        AND (lower(trim(c."nome")) = lower(trim(p2."banco")) OR lower(trim(coalesce(c."banco", ''))) = lower(trim(p2."banco")))
      HAVING count(*) = 1) AS conta_id
  FROM "pagamentos_conta_pagar" p2
  JOIN "contas_pagar" cp ON cp.id = p2."conta_pagar_id"
  WHERE p2."conta_bancaria_id" IS NULL AND trim(coalesce(p2."banco", '')) <> ''
) x
WHERE p.id = x.pagamento_id AND x.conta_id IS NOT NULL;

COMMIT;

-- Conferência A (só leitura; rodar antes e depois do UPDATE):
-- SELECT count(*) FILTER (WHERE p."conta_bancaria_id" IS NOT NULL) AS ja_tem,
--        count(*) FILTER (WHERE p."conta_bancaria_id" IS NULL AND (
--          SELECT count(*) FROM "contas_bancarias" c WHERE c."empresa_id" = cp."empresa_id"
--            AND (lower(trim(c."nome")) = lower(trim(p."banco")) OR lower(trim(coalesce(c."banco", ''))) = lower(trim(p."banco")))) = 1) AS acham,
--        count(*) FILTER (WHERE p."conta_bancaria_id" IS NULL AND trim(coalesce(p."banco", '')) = '') AS sem_texto,
--        count(*) AS pagamentos
-- FROM "pagamentos_conta_pagar" p JOIN "contas_pagar" cp ON cp.id = p."conta_pagar_id";
--
-- Conferência B (só leitura): os textos que ficam sem conta, por empresa, com a quantidade e o total.
-- SELECT e."nome" AS empresa, trim(p."banco") AS texto, count(*) AS pagamentos, sum(p."valor") AS total
-- FROM "pagamentos_conta_pagar" p
-- JOIN "contas_pagar" cp ON cp.id = p."conta_pagar_id"
-- JOIN "empresas" e ON e.id = cp."empresa_id"
-- WHERE p."conta_bancaria_id" IS NULL AND trim(coalesce(p."banco", '')) <> ''
-- GROUP BY e."nome", trim(p."banco") ORDER BY e."nome", count(*) DESC;
