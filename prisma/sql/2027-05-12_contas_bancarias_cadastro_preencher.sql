-- Contas bancárias: preenche o que dá nas contas que JÁ existem (UPDATE, separado do aditivo).
-- Rodar DEPOIS de 2027-05-12_contas_bancarias_cadastro.sql. Idempotente: só mexe onde ainda está vazio.
--
-- Ordem (cada passo é um comando):
--   1. Conferência A (no fim deste arquivo): quantas contas ganham o código do banco e quantas ficam sem; e quantas
--      integrações do Inter acham a conta. Levar ao dono.
--   2. Os 2 UPDATE abaixo (BEGIN ... COMMIT).
--   3. Conferência A de novo: "ganham" vai a 0.
--   4. Conferência B (no fim): as contas que ficaram sem código, para o dono escolher o banco na tela.
--
-- O que faz:
--  a) "codigo_banco" das contas antigas, pelo que foi digitado em "banco" e no nome da conta: primeiro um código de 3
--     dígitos escrito ("Banco Inter (077)", "077 - Inter"); senão o nome dos dez bancos mais usados (Inter, Itaú,
--     Bradesco, Santander, Banco do Brasil, Caixa Econômica ou CEF, Sicoob, Sicredi, Nubank, C6; "Caixa" sozinho é o
--     caixa da loja e fica sem código). Não muda "banco" nem o nome.
--  b) "integracoes_inter"."conta_bancaria_id": a conta ativa da empresa em que o boleto cai, do mesmo jeito que a baixa
--     acha hoje: a conta com o mesmo número da integração; senão a única conta do Inter (código 077). Sem uma conta só,
--     fica vazio (a empresa liga "Emite boleto" na conta, na tela).
-- Não muda saldo, conta padrão nem nada além dessas duas colunas.

BEGIN;

-- a) código do banco
UPDATE "contas_bancarias" c SET "codigo_banco" = x.codigo
FROM (
  SELECT id, COALESCE(
    substring(coalesce("banco", '') FROM '(?:^|\D)(\d{3})(?:\D|$)'),
    CASE
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ '\minter\M' THEN '077'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'ita[uú]' THEN '341'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'bradesco' THEN '237'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'santander' THEN '033'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'banco do brasil|\mbb\M' THEN '001'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'caixa econ[oô]mica|\mcef\M' THEN '104'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'sicoob' THEN '756'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'sicredi' THEN '748'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ 'nubank' THEN '260'
      WHEN lower(coalesce("banco", '') || ' ' || "nome") ~ '\mc6\M' THEN '336'
    END) AS codigo
  FROM "contas_bancarias" WHERE "codigo_banco" IS NULL
) x
WHERE c.id = x.id AND x.codigo IS NOT NULL;

-- b) a conta em que o boleto do Inter cai
UPDATE "integracoes_inter" i SET "conta_bancaria_id" = x.conta_id
FROM (
  SELECT i2.id AS integracao_id, COALESCE(
    (SELECT min(c.id) FROM "contas_bancarias" c
      WHERE c."empresa_id" = i2."empresa_id" AND c."ativo"
        AND regexp_replace(coalesce(i2."conta_corrente", ''), '\D', '', 'g') <> ''
        AND regexp_replace(coalesce(c."conta", ''), '\D', '', 'g') = regexp_replace(i2."conta_corrente", '\D', '', 'g')
      HAVING count(*) = 1),
    (SELECT min(c.id) FROM "contas_bancarias" c
      WHERE c."empresa_id" = i2."empresa_id" AND c."ativo" AND c."codigo_banco" = '077'
      HAVING count(*) = 1)
  ) AS conta_id
  FROM "integracoes_inter" i2 WHERE i2."conta_bancaria_id" IS NULL
) x
WHERE i.id = x.integracao_id AND x.conta_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "integracoes_inter" o WHERE o."conta_bancaria_id" = x.conta_id);

COMMIT;

-- Conferência A (só leitura; rodar antes e depois dos UPDATE):
-- SELECT 'contas' AS o_que,
--        count(*) FILTER (WHERE "codigo_banco" IS NOT NULL) AS ja_tem,
--        count(*) FILTER (WHERE "codigo_banco" IS NULL AND (coalesce("banco", '') ~ '(?:^|\D)\d{3}(?:\D|$)'
--          OR lower(coalesce("banco", '') || ' ' || "nome") ~ '\minter\M|ita[uú]|bradesco|santander|banco do brasil|\mbb\M|caixa econ[oô]mica|\mcef\M|sicoob|sicredi|nubank|\mc6\M')) AS ganham,
--        count(*) FILTER (WHERE "codigo_banco" IS NULL AND NOT (coalesce("banco", '') ~ '(?:^|\D)\d{3}(?:\D|$)'
--          OR lower(coalesce("banco", '') || ' ' || "nome") ~ '\minter\M|ita[uú]|bradesco|santander|banco do brasil|\mbb\M|caixa econ[oô]mica|\mcef\M|sicoob|sicredi|nubank|\mc6\M')) AS ficam_sem
-- FROM "contas_bancarias"
-- UNION ALL
-- SELECT 'integracoes do Inter (com conta / sem conta)', count("conta_bancaria_id"), 0, count(*) FILTER (WHERE "conta_bancaria_id" IS NULL)
-- FROM "integracoes_inter";
--
-- Conferência B (só leitura): as contas que ficaram sem o código do banco, por empresa.
-- SELECT e."nome" AS empresa, c."nome" AS conta, c."banco", c."ativo"
-- FROM "contas_bancarias" c JOIN "empresas" e ON e.id = c."empresa_id"
-- WHERE c."codigo_banco" IS NULL ORDER BY e."nome", c."nome";
