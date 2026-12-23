-- MARCADORES NO CLIENTE: PREENCHIMENTO com as etiquetas em texto que o cliente JÁ TEM (dado existente: arquivo separado).
--
-- O cadastro do cliente tinha etiquetas digitadas ("clientes"."etiquetas", texto[]). A tela passa a usar os Marcadores.
-- Este arquivo só INCLUI:
--   1. um marcador (na cor padrão) para cada etiqueta que ainda não tem marcador com o mesmo nome na empresa (sem caixa);
--   2. o vínculo do cliente com o marcador de cada etiqueta dele.
-- Nada é alterado nem apagado: a coluna "etiquetas" fica como está. Roda UMA vez, logo depois de
-- 2027-07-05_cliente_marcadores.sql. Rodar de novo não duplica, mas devolve ao cliente o marcador tirado depois na tela.
--
-- Para ver antes quantos clientes e etiquetas entram (só leitura):
--   SELECT "empresa_id", count(*) AS clientes, sum(cardinality("etiquetas")) AS etiquetas FROM "clientes"
--    WHERE cardinality("etiquetas") > 0 GROUP BY 1;
-- Aplicar:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_cliente_marcadores_preencher.sql

BEGIN;

INSERT INTO "os_marcadores" ("id", "empresa_id", "nome", "cor", "ativo", "criado_em")
SELECT DISTINCT ON (c."empresa_id", lower(btrim(e)))
       'mkc_' || md5(c."empresa_id" || ':' || lower(btrim(e))), c."empresa_id", btrim(e), '#0E7490', true, CURRENT_TIMESTAMP
  FROM "clientes" c, unnest(c."etiquetas") AS e
 WHERE btrim(e) <> ''
   AND NOT EXISTS (SELECT 1 FROM "os_marcadores" m WHERE m."empresa_id" = c."empresa_id" AND lower(m."nome") = lower(btrim(e)))
 ORDER BY c."empresa_id", lower(btrim(e)), btrim(e)
ON CONFLICT DO NOTHING;

INSERT INTO "cliente_marcador_vinculos" ("cliente_id", "marcador_id", "empresa_id", "criado_em")
SELECT DISTINCT ON (c."id", lower(m."nome")) c."id", m."id", c."empresa_id", CURRENT_TIMESTAMP
  FROM "clientes" c, unnest(c."etiquetas") AS e
  JOIN "os_marcadores" m ON lower(m."nome") = lower(btrim(e))
 WHERE m."empresa_id" = c."empresa_id"
 ORDER BY c."id", lower(m."nome"), m."ativo" DESC, m."criado_em"
ON CONFLICT DO NOTHING;

COMMIT;
