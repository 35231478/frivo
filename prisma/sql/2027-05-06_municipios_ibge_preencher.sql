-- Lista nacional de municípios (IBGE): o código IBGE nos cadastros que JÁ existem (UPDATE, separado do aditivo).
-- Rodar DEPOIS de 2027-05-06_municipios_ibge.sql e depois que o sistema preencher a tabela "municipios" (sozinho: na
-- rotina diária /api/cron/municipios ou no primeiro uso do campo de cidade). Não há carga manual.
--
-- Ordem (cada passo é um comando):
--   1. Conferência A: SELECT count(*) FROM "municipios";  -- tem de dar 5571. Menos que isso: a tabela ainda não foi
--      preenchida; espere a rotina do dia (ou abra um cadastro com campo de cidade) e confira de novo.
--   2. Conferência B (no fim deste arquivo): quantos casam e quantos não casam, por tabela. Levar ao dono.
--   3. Os 4 UPDATE abaixo (BEGIN ... COMMIT).
--   4. Conferência B de novo: "casam" vai a 0 e vira "ja_com_codigo"; "nao_casam" fica igual.
--   5. Conferência C (no fim): as cidades que não casam, com quantos cadastros cada uma, para o dono corrigir.
--
-- O que faz: onde "codigo_ibge" está vazio, procura a cidade + UF do endereço na lista e grava o código. Só isso:
--  - empresas, clientes e unidades (locais): pela cidade e pelo estado do endereço;
--  - iss_municipios (regras de ISS de cada empresa): pela UF e pela cidade da regra.
-- Não muda o nome da cidade, a UF nem nenhum outro campo. Cidade que não está na lista (grafia diferente, vazia)
-- continua sem código; a tela mostra "fora da lista" e o código entra quando alguém escolher a cidade.
-- Idempotente: rodar de novo só preenche o que ainda estiver vazio. Pode rodar de novo a qualquer momento (por
-- exemplo, depois de uma importação de clientes, que grava o endereço sem passar pelas telas).
--
-- O casamento é o mesmo do sistema (lib/nfse/municipio.ts › normalizarNome): sem acento, minúsculas, o que não for
-- letra ou número vira um espaço ("Olhos-d'Água" = "olhos d agua"). Sem extensão do PostgreSQL (unaccent): translate.

BEGIN;

-- empresas
UPDATE "empresas" e SET "codigo_ibge" = m."codigo_ibge"
FROM "municipios" m
WHERE e."codigo_ibge" IS NULL
  AND m."uf" = upper(btrim(e."estado"))
  AND m."nome_busca" = btrim(regexp_replace(lower(translate(e."cidade",
        'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
        'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy')), '[^a-z0-9]+', ' ', 'g'));

-- clientes
UPDATE "clientes" c SET "codigo_ibge" = m."codigo_ibge"
FROM "municipios" m
WHERE c."codigo_ibge" IS NULL
  AND m."uf" = upper(btrim(c."estado"))
  AND m."nome_busca" = btrim(regexp_replace(lower(translate(c."cidade",
        'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
        'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy')), '[^a-z0-9]+', ' ', 'g'));

-- unidades (os locais de atendimento dos clientes)
UPDATE "unidades" u SET "codigo_ibge" = m."codigo_ibge"
FROM "municipios" m
WHERE u."codigo_ibge" IS NULL
  AND m."uf" = upper(btrim(u."estado"))
  AND m."nome_busca" = btrim(regexp_replace(lower(translate(u."cidade",
        'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
        'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy')), '[^a-z0-9]+', ' ', 'g'));

-- iss_municipios (a chave já é "UF|nome normalizado")
UPDATE "iss_municipios" r SET "codigo_ibge" = m."codigo_ibge"
FROM "municipios" m
WHERE r."codigo_ibge" IS NULL
  AND m."uf" = r."uf"
  AND m."nome_busca" = split_part(r."chave", '|', 2);

COMMIT;

-- Conferência B (só leitura; rodar antes e depois dos UPDATE): por tabela, quantos cadastros têm cidade, quantos já
-- têm o código, quantos CASAM com a lista (o UPDATE preenche) e quantos NÃO CASAM (ficam sem código).
-- WITH enderecos AS (
--   SELECT 'empresas' AS tabela, "codigo_ibge", "cidade", "estado" FROM "empresas"
--   UNION ALL SELECT 'clientes', "codigo_ibge", "cidade", "estado" FROM "clientes"
--   UNION ALL SELECT 'unidades', "codigo_ibge", "cidade", "estado" FROM "unidades"
-- ), casamento AS (
--   SELECT e.tabela, e."codigo_ibge", m."codigo_ibge" AS achado
--   FROM enderecos e LEFT JOIN "municipios" m ON m."uf" = upper(btrim(e."estado"))
--    AND m."nome_busca" = btrim(regexp_replace(lower(translate(e."cidade",
--          'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
--          'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy')), '[^a-z0-9]+', ' ', 'g'))
--   WHERE coalesce(btrim(e."cidade"), '') <> ''
--   UNION ALL
--   SELECT 'iss_municipios', r."codigo_ibge", m."codigo_ibge"
--   FROM "iss_municipios" r LEFT JOIN "municipios" m ON m."uf" = r."uf" AND m."nome_busca" = split_part(r."chave", '|', 2)
-- )
-- SELECT tabela, count(*) AS com_cidade, count("codigo_ibge") AS ja_com_codigo,
--        count(*) FILTER (WHERE "codigo_ibge" IS NULL AND achado IS NOT NULL) AS casam,
--        count(*) FILTER (WHERE "codigo_ibge" IS NULL AND achado IS NULL) AS nao_casam
-- FROM casamento GROUP BY tabela ORDER BY tabela;
--
-- Conferência C (só leitura): as cidades que não casam (grafia diferente, cidade de outra UF, UF vazia), com quantos
-- cadastros cada uma. O código entra quando alguém escolher a cidade na lista, no próprio cadastro.
-- SELECT tabela, cidade, estado, count(*) AS cadastros FROM (
--   SELECT 'empresas' AS tabela, "cidade", "estado", "codigo_ibge" FROM "empresas"
--   UNION ALL SELECT 'clientes', "cidade", "estado", "codigo_ibge" FROM "clientes"
--   UNION ALL SELECT 'unidades', "cidade", "estado", "codigo_ibge" FROM "unidades"
-- ) e WHERE "codigo_ibge" IS NULL AND coalesce(btrim("cidade"), '') <> ''
-- GROUP BY tabela, cidade, estado ORDER BY cadastros DESC, tabela, cidade;
