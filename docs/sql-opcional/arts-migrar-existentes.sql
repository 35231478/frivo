-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL — leva as ARTs DIGITADAS hoje (contratos e PMOCs) para o cadastro único de ARTs
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: cria linhas a partir do dado existente, então quem
-- decide rodar é o responsável, depois de olhar a prévia abaixo. Pré-requisito: prisma/sql/2027-03-30_arts.sql.
--
-- Sem este arquivo nada quebra: os contratos, PMOCs e orçamentos continuam mostrando o número digitado (a tela mostra
-- "(digitado, sem cadastro)") e quem editar escolhe/cadastra a ART. Com ele, de uma vez:
--
--   1. Cada número de ART distinto (por empresa, sem espaços nas pontas) dos CONTRATOS vira uma ART Individual do
--      cliente do contrato mais recente com esse número: início = início do contrato; término = o vencimento da ART
--      digitado no contrato, ou, sem ele, o fim do contrato; RT = o do contrato.
--   2. Os números que só existem em PMOCs viram ART Individual do cliente do plano, com o RT e o registro do plano,
--      início = início do plano e SEM TÉRMINO (o plano não diz quando a ART vence: o escritório completa no cadastro;
--      sem término a ART não gera aviso nem renovação). O arquivo da ART anexado no plano vai junto.
--   3. A ART vinda de contrato que ficou sem arquivo recebe o arquivo de um PMOC do mesmo cliente com o mesmo número.
--   4. Cada contrato com número de ART ganha o item (o vínculo) na ART do MESMO cliente com esse número — só se ainda
--      não tem ART aberta.
--   5. PMOCs e orçamentos sem ART do cadastro passam a apontar para a ART do MESMO cliente com o mesmo número.
--
-- Número repetido em clientes DIFERENTES da mesma empresa: a ART fica com um cliente (passo 1/2) e os registros dos
-- outros clientes continuam só com o número digitado — a última consulta da prévia lista esses casos.
-- Nada é apagado e nenhuma coluna existente muda: art_numero/art_vencimento e o anexo antigo do PMOC ficam como estão.
-- Idempotente: ids determinísticos + ON CONFLICT DO NOTHING + "só onde ainda está vazio"; rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/sql-opcional/arts-migrar-existentes.sql
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA (só leitura): quantos números de ART distintos viram cadastro, por empresa e origem
SELECT e."nome" AS empresa, x.origem, count(DISTINCT x.numero) AS arts
FROM (
  SELECT "empresa_id", btrim("art_numero") AS numero, 'contrato' AS origem FROM "contratos" WHERE btrim(coalesce("art_numero", '')) <> ''
  UNION ALL
  SELECT "empresa_id", btrim("art_numero"), 'pmoc' FROM "pmocs" WHERE btrim(coalesce("art_numero", '')) <> ''
) x
JOIN "empresas" e ON e."id" = x."empresa_id"
WHERE NOT EXISTS (SELECT 1 FROM "arts" a WHERE a."empresa_id" = x."empresa_id" AND a."numero" = x.numero)
GROUP BY e."nome", x.origem
ORDER BY e."nome", x.origem;

-- PRÉVIA (só leitura): o mesmo número em mais de um cliente (fica com um; os outros continuam só com o número)
SELECT e."nome" AS empresa, x.numero, count(DISTINCT x."cliente_id") AS clientes
FROM (
  SELECT "empresa_id", "cliente_id", btrim("art_numero") AS numero FROM "contratos" WHERE btrim(coalesce("art_numero", '')) <> ''
  UNION ALL
  SELECT "empresa_id", "cliente_id", btrim("art_numero") FROM "pmocs" WHERE btrim(coalesce("art_numero", '')) <> ''
) x
JOIN "empresas" e ON e."id" = x."empresa_id"
GROUP BY e."nome", x.numero
HAVING count(DISTINCT x."cliente_id") > 1
ORDER BY e."nome", x.numero;

BEGIN;

-- 1. ARTs a partir dos contratos (o contrato mais recente com o número decide cliente, RT e datas)
INSERT INTO "arts" ("id", "empresa_id", "cliente_id", "numero", "tipo", "responsavel_tecnico_id", "inicio", "termino", "criado_em", "atualizado_em")
SELECT DISTINCT ON (c."empresa_id", btrim(c."art_numero"))
  'artm_' || md5(c."empresa_id" || '|' || btrim(c."art_numero")),
  c."empresa_id", c."cliente_id", btrim(c."art_numero"), 'INDIVIDUAL', c."responsavel_tecnico_id",
  c."data_inicio"::date, coalesce(c."art_vencimento", c."data_fim")::date, now(), now()
FROM "contratos" c
WHERE btrim(coalesce(c."art_numero", '')) <> ''
ORDER BY c."empresa_id", btrim(c."art_numero"), coalesce(c."art_vencimento", c."data_fim") DESC NULLS LAST, c."data_inicio" DESC, c."id"
ON CONFLICT DO NOTHING;

-- 2. ARTs que só existem nos PMOCs (o plano mais recente com o número; com o arquivo anexado nele)
INSERT INTO "arts" ("id", "empresa_id", "cliente_id", "numero", "tipo", "responsavel_tecnico_id", "registro_rt", "inicio",
  "arquivo_nome", "arquivo_tipo", "arquivo_tamanho", "conteudo", "arquivo_pendente", "criado_em", "atualizado_em")
SELECT DISTINCT ON (p."empresa_id", btrim(p."art_numero"))
  'artm_' || md5(p."empresa_id" || '|' || btrim(p."art_numero")),
  p."empresa_id", p."cliente_id", btrim(p."art_numero"), 'INDIVIDUAL', p."responsavel_tecnico_id", nullif(btrim(coalesce(p."rt_crea", '')), ''),
  p."data_inicio",
  CASE WHEN p."art_arquivo" IS NOT NULL THEN coalesce(p."art_arquivo_nome", 'ART') END,
  CASE WHEN p."art_arquivo" IS NOT NULL THEN p."art_arquivo_tipo" END,
  CASE WHEN p."art_arquivo" IS NOT NULL THEN p."art_arquivo_tamanho" END,
  coalesce(p."art_arquivo", ''), p."art_arquivo" IS NOT NULL, now(), now()
FROM "pmocs" p
WHERE btrim(coalesce(p."art_numero", '')) <> ''
ORDER BY p."empresa_id", btrim(p."art_numero"), (p."art_arquivo" IS NOT NULL) DESC, p."data_expiracao" DESC, p."id"
ON CONFLICT DO NOTHING;

-- 3. ART migrada de contrato e ainda sem arquivo: o arquivo de um PMOC do mesmo cliente com o mesmo número
UPDATE "arts" a SET
  "arquivo_nome" = coalesce(p."art_arquivo_nome", 'ART'), "arquivo_tipo" = p."art_arquivo_tipo", "arquivo_tamanho" = p."art_arquivo_tamanho",
  "conteudo" = p."art_arquivo", "arquivo_pendente" = true, "atualizado_em" = now()
FROM (
  SELECT DISTINCT ON ("empresa_id", "cliente_id", btrim("art_numero")) "empresa_id", "cliente_id", btrim("art_numero") AS numero,
    "art_arquivo", "art_arquivo_nome", "art_arquivo_tipo", "art_arquivo_tamanho"
  FROM "pmocs"
  WHERE "art_arquivo" IS NOT NULL AND btrim(coalesce("art_numero", '')) <> ''
  ORDER BY "empresa_id", "cliente_id", btrim("art_numero"), "data_expiracao" DESC, "id"
) p
WHERE a."id" LIKE 'artm\_%' AND a."arquivo_nome" IS NULL AND a."chave_arquivo" IS NULL
  AND a."empresa_id" = p."empresa_id" AND a."cliente_id" = p."cliente_id" AND a."numero" = p.numero;

-- 4. O vínculo do contrato com a ART (o item), só para o contrato do MESMO cliente e ainda sem ART aberta
INSERT INTO "art_itens" ("id", "empresa_id", "art_id", "contrato_id", "criado_em", "atualizado_em")
SELECT 'artim_' || md5(c."id"), c."empresa_id", a."id", c."id", now(), now()
FROM "contratos" c
JOIN "arts" a ON a."empresa_id" = c."empresa_id" AND a."numero" = btrim(c."art_numero") AND a."cliente_id" = c."cliente_id"
WHERE btrim(coalesce(c."art_numero", '')) <> ''
  AND NOT EXISTS (SELECT 1 FROM "art_itens" i WHERE i."empresa_id" = c."empresa_id" AND i."contrato_id" = c."id" AND i."encerrado_em" IS NULL)
ON CONFLICT DO NOTHING;

-- 5. PMOCs e orçamentos apontam para a ART do mesmo cliente com o mesmo número (só os que ainda não apontam)
UPDATE "pmocs" p SET "art_id" = a."id"
FROM "arts" a
WHERE p."art_id" IS NULL AND btrim(coalesce(p."art_numero", '')) <> ''
  AND a."empresa_id" = p."empresa_id" AND a."cliente_id" = p."cliente_id" AND a."numero" = btrim(p."art_numero");

UPDATE "orcamentos" o SET "art_id" = a."id"
FROM "arts" a
WHERE o."art_id" IS NULL AND btrim(coalesce(o."art_numero", '')) <> ''
  AND a."empresa_id" = o."empresa_id" AND a."cliente_id" = o."cliente_id" AND a."numero" = btrim(o."art_numero");

COMMIT;
