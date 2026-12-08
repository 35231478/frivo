-- Lista nacional de municípios (IBGE): o código IBGE nos cadastros que JÁ existem (UPDATE, separado do aditivo).
-- Rodar DEPOIS de 2027-05-06_municipios_ibge.sql e de 2027-05-06_municipios_ibge_carga.sql.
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

-- Conferência (só leitura): quantos endereços ficaram sem código, por tabela (cidade fora da lista ou vazia)
-- SELECT 'empresas', count(*) FROM "empresas" WHERE "codigo_ibge" IS NULL AND coalesce(btrim("cidade"), '') <> ''
-- UNION ALL SELECT 'clientes', count(*) FROM "clientes" WHERE "codigo_ibge" IS NULL AND coalesce(btrim("cidade"), '') <> ''
-- UNION ALL SELECT 'unidades', count(*) FROM "unidades" WHERE "codigo_ibge" IS NULL AND coalesce(btrim("cidade"), '') <> ''
-- UNION ALL SELECT 'iss_municipios', count(*) FROM "iss_municipios" WHERE "codigo_ibge" IS NULL;
