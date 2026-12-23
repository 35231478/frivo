-- NÃO RODA SOZINHO. Vai para o Edione decidir (altera dado existente).
--
-- CADASTRO ÚNICO (Frente F, item 5): liga cada fornecedor que já existe ao cliente de MESMO CPF/CNPJ da MESMA empresa
-- (fornecedores.cliente_id). Depois disso o cliente mostra o perfil Fornecedor e o fornecedor mostra "também cliente".
-- Não cria, não apaga e não muda nenhum outro campo: só preenche fornecedores.cliente_id onde está vazio.
--
-- Regras (as mesmas da tela, lib/clientes/perfis-server.ts):
--   - compara só os dígitos do documento ("11.222.333/0001-81" = "11222333000181"), dentro da empresa;
--   - só liga quando há EXATAMENTE um cliente com aquele documento na empresa e ele ainda não tem fornecedor ligado;
--   - fornecedor sem documento, ou já ligado, fica como está.
--
-- Precisa do arquivo prisma/sql/2027-06-30_cadastro_unico_perfis.sql antes (a coluna cliente_id).
--
-- PASSO 1, só leitura: o que mudaria (uma linha por fornecedor), e os casos que ficam de fora com o motivo.
--   psql "$DATABASE_URL" -f prisma/sql/2027-06-30_cadastro_unico_ligar_fornecedores_NAO_RODAR.sql
--   roda só o SELECT abaixo: o UPDATE está dentro de um bloco comentado.
--
-- PASSO 2, se o resultado estiver certo: descomentar o bloco do UPDATE e rodar de novo.

WITH f AS (
  SELECT f."id", f."empresa_id", f."nome", f."documento", regexp_replace(coalesce(f."documento", ''), '\D', '', 'g') AS dig
  FROM "fornecedores" f
  WHERE f."cliente_id" IS NULL
),
c AS (
  SELECT c."id", c."empresa_id", c."nome", regexp_replace(c."cpf_cnpj", '\D', '', 'g') AS dig,
         EXISTS (SELECT 1 FROM "fornecedores" x WHERE x."cliente_id" = c."id") AS ja_ligado
  FROM "clientes" c
),
par AS (
  SELECT f."id" AS fornecedor_id, f."empresa_id", f."nome" AS fornecedor, f."documento",
         count(c."id") AS clientes, min(c."id") AS cliente_id, min(c."nome") AS cliente, bool_or(c."ja_ligado") AS ja_ligado
  FROM f JOIN c ON c."empresa_id" = f."empresa_id" AND c."dig" = f."dig" AND f."dig" <> ''
  GROUP BY f."id", f."empresa_id", f."nome", f."documento"
)
SELECT "empresa_id", "fornecedor_id", "fornecedor", "documento", "cliente_id", "cliente",
       CASE WHEN "clientes" > 1 THEN 'FICA DE FORA: mais de um cliente com este documento'
            WHEN "ja_ligado" THEN 'FICA DE FORA: o cliente já tem fornecedor ligado'
            ELSE 'LIGA' END AS "o_que_acontece"
FROM par
ORDER BY "empresa_id", "o_que_acontece", "fornecedor";

/* PASSO 2: descomente este bloco para ligar (uma transação só).

BEGIN;

WITH f AS (
  SELECT f."id", f."empresa_id", regexp_replace(coalesce(f."documento", ''), '\D', '', 'g') AS dig
  FROM "fornecedores" f
  WHERE f."cliente_id" IS NULL
),
c AS (
  SELECT c."id", c."empresa_id", regexp_replace(c."cpf_cnpj", '\D', '', 'g') AS dig
  FROM "clientes" c
  WHERE NOT EXISTS (SELECT 1 FROM "fornecedores" x WHERE x."cliente_id" = c."id")
),
unico AS (
  SELECT f."id" AS fornecedor_id, min(c."id") AS cliente_id
  FROM f JOIN c ON c."empresa_id" = f."empresa_id" AND c."dig" = f."dig" AND f."dig" <> ''
  GROUP BY f."id"
  HAVING count(c."id") = 1
     AND (SELECT count(*) FROM "clientes" t WHERE t."empresa_id" = min(c."empresa_id") AND regexp_replace(t."cpf_cnpj", '\D', '', 'g') = min(f."dig")) = 1
),
-- dois fornecedores com o mesmo documento na empresa não acontecem (único por empresa e documento), mas com
-- pontuação diferente podem: aí liga só o primeiro, para respeitar o "um fornecedor por cliente"
um_por_cliente AS (
  SELECT DISTINCT ON (cliente_id) fornecedor_id, cliente_id FROM unico ORDER BY cliente_id, fornecedor_id
)
UPDATE "fornecedores" f SET "cliente_id" = u.cliente_id
FROM um_por_cliente u
WHERE f."id" = u.fornecedor_id AND f."cliente_id" IS NULL;

COMMIT;

*/
