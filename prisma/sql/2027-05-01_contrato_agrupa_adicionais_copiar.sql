-- "AGRUPA ADICIONAIS NA FATURA" NO CONTRATO: CÓPIA do valor do cliente para os contratos que JÁ EXISTEM (dado existente:
-- arquivo separado). NÃO APLICAR junto com a coluna: roda só quando a opção for para a tela do contrato.
--
-- Rodar DEPOIS de 2027-05-01_contrato_agrupa_adicionais.sql (que cria a coluna). Para cada contrato de TODAS as
-- empresas com "agrupa_adicionais" VAZIO, grava o valor do cliente dele ("clientes"."agrupa_adicionais").
--
-- O faturamento não muda com a cópia: com a coluna vazia ele já lê o valor do cliente, e depois dela lê o mesmo valor
-- no contrato. A cópia só deixa a opção visível e editável no contrato.
--
-- SÓ toca contratos com a coluna VAZIA: o que já foi escolhido no contrato nunca é trocado, e rodar de novo não muda
-- nada. A coluna do cliente fica como está. Nenhuma outra coluna, nenhuma outra tabela, nenhum DELETE.
--
-- Conferência ANTES (quantos contratos vão receber o valor, por valor do cliente):
--   SELECT cl.agrupa_adicionais, count(*) FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
--    WHERE c.agrupa_adicionais IS NULL GROUP BY 1;
--
-- Conferência DEPOIS (nenhum contrato vazio, e nenhum diferente do cliente entre os copiados):
--   SELECT count(*) AS vazios FROM contratos WHERE agrupa_adicionais IS NULL;
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-01_contrato_agrupa_adicionais_copiar.sql

BEGIN;

UPDATE "contratos" AS c
   SET "agrupa_adicionais" = cl."agrupa_adicionais"
  FROM "clientes" AS cl
 WHERE cl."id" = c."cliente_id"
   AND c."agrupa_adicionais" IS NULL;

COMMIT;
