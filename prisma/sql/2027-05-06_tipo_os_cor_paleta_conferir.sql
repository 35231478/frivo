-- P-14 (aprovada pelo Edione em 08/12): COR DO TIPO DE OS SEM VERDE, VERMELHO E ÂMBAR. CONFERÊNCIA, SÓ LEITURA.
--
-- Rodar ANTES do 2027-05-06_tipo_os_cor_paleta_aplicar.sql (mostra quantos tipos mudam e o de-para de cada um) e
-- DEPOIS dele (o "(total)" tem de dar 0). Não grava nada: são duas consultas SELECT.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_tipo_os_cor_paleta_conferir.sql
--
-- A regra é a mesma do código (lib/os/cor-tipo-os.ts), pelo matiz da cor gravada (graus, HSL):
--   vermelho    de 345 a 15    → Rosa      #BE185D
--   âmbar       de 15 a 70     → Fúcsia    #A21CAF   (laranja, âmbar e amarelo)
--   verde       de 70 a 165    → Petróleo  #0E7490
--   verde-água  de 165 a 180   → Marinho   #1E3A8A
--   cinza (maior canal menos o menor abaixo de 39), outro matiz ou texto que não é cor: fica como está.
-- As cores mais comuns, para conferir à mão:
--   #22c55e (Manutenção Preventiva de fábrica)  → #0E7490      #15803D (verde do seletor)    → #0E7490
--   #ef4444 (Manutenção Corretiva de fábrica)   → #BE185D      #B42318 (vermelho do seletor) → #BE185D
--   #f59e0b (Orçamento/Vistoria de fábrica)     → #A21CAF      #B45309 (âmbar do seletor)    → #A21CAF
--   #0d9488 (PMOC de fábrica), #14b8a6, #0F766E → #1E3A8A      #A16207 (amarelo)             → #A21CAF
--   ficam: #3b82f6, #8b5cf6, #06b6d4, #0EA5E9, #0E7490, #1D4ED8, #6D28D9, #BE185D, #4338CA, #475569.

-- 1) O NÚMERO: tipos de OS que mudam de cor, por empresa (e quantos deles estão ativos), e as atividades desses
--    tipos. A última linha, "(total)", é o número de tipos afetados: 0 depois do UPDATE.
WITH cores AS (
  SELECT t."id", t."empresa_id", t."nome", t."ativo", t."cor", lower(btrim(t."cor")) AS c FROM "tipos_os" t
), hex AS (
  SELECT c.*, CASE WHEN c.c ~ '^#[0-9a-f]{6}([0-9a-f]{2})?$' THEN substr(c.c, 2, 6)
                   WHEN c.c ~ '^#[0-9a-f]{3}([0-9a-f]{2})?$'
                     THEN repeat(substr(c.c, 2, 1), 2) || repeat(substr(c.c, 3, 1), 2) || repeat(substr(c.c, 4, 1), 2) END AS h
    FROM cores c
), canais AS (
  SELECT x.*, ('x' || substr(x.h, 1, 2))::bit(8)::int AS r, ('x' || substr(x.h, 3, 2))::bit(8)::int AS g,
         ('x' || substr(x.h, 5, 2))::bit(8)::int AS b
    FROM hex x
), croma AS (
  SELECT k.*, greatest(k.r, k.g, k.b) AS mx, greatest(k.r, k.g, k.b) - least(k.r, k.g, k.b) AS croma FROM canais k
), bruto AS (
  SELECT m.*, CASE WHEN m.croma = 0 THEN 0
                   WHEN m.mx = m.r THEN (60 * (m.g - m.b))::float8 / m.croma
                   WHEN m.mx = m.g THEN (60 * (m.b - m.r))::float8 / m.croma + 120
                   ELSE (60 * (m.r - m.g))::float8 / m.croma + 240 END AS v
    FROM croma m
), matiz AS (
  SELECT u.*, CASE WHEN u.v < 0 THEN u.v + 360 ELSE u.v END AS matiz FROM bruto u
), familia AS (
  SELECT f.*, CASE WHEN f.h IS NULL OR f.croma < 39 THEN NULL
                   WHEN f.matiz >= 345 OR f.matiz < 15 THEN 'vermelho'
                   WHEN f.matiz < 70 THEN 'ambar'
                   WHEN f.matiz < 165 THEN 'verde'
                   WHEN f.matiz < 180 THEN 'verde-agua' END AS familia
    FROM matiz f
), de_para ("familia", "cor_nova", "nome_cor") AS (
  VALUES ('vermelho', '#BE185D', 'Rosa'), ('ambar', '#A21CAF', 'Fúcsia'), ('verde', '#0E7490', 'Petróleo'), ('verde-agua', '#1E3A8A', 'Marinho')
), a_mudar AS (
  SELECT fa."id", fa."empresa_id", fa."ativo" FROM familia fa JOIN de_para dp ON dp."familia" = fa.familia
)
SELECT coalesce(e."nome", '(total)') AS empresa,
       count(am."id") AS tipos_a_mudar,
       count(am."id") FILTER (WHERE am."ativo") AS ativos,
       coalesce(sum((SELECT count(*) FROM "atividades_os" a WHERE a."tipo_os_id" = am."id")), 0) AS atividades_desses_tipos
  FROM a_mudar am
  JOIN "empresas" e ON e."id" = am."empresa_id"
 GROUP BY GROUPING SETS ((e."id", e."nome"), ())
 ORDER BY (e."id" IS NULL), e."nome";

-- 2) O DE-PARA, linha a linha: empresa, tipo, cor antiga e cor nova. "mesma_cor_que": outro tipo ATIVO da mesma
--    empresa que fica com a mesma cor depois do UPDATE (o escritório troca uma delas, se quiser).
WITH cores AS (
  SELECT t."id", t."empresa_id", t."nome", t."ativo", t."cor", lower(btrim(t."cor")) AS c FROM "tipos_os" t
), hex AS (
  SELECT c.*, CASE WHEN c.c ~ '^#[0-9a-f]{6}([0-9a-f]{2})?$' THEN substr(c.c, 2, 6)
                   WHEN c.c ~ '^#[0-9a-f]{3}([0-9a-f]{2})?$'
                     THEN repeat(substr(c.c, 2, 1), 2) || repeat(substr(c.c, 3, 1), 2) || repeat(substr(c.c, 4, 1), 2) END AS h
    FROM cores c
), canais AS (
  SELECT x.*, ('x' || substr(x.h, 1, 2))::bit(8)::int AS r, ('x' || substr(x.h, 3, 2))::bit(8)::int AS g,
         ('x' || substr(x.h, 5, 2))::bit(8)::int AS b
    FROM hex x
), croma AS (
  SELECT k.*, greatest(k.r, k.g, k.b) AS mx, greatest(k.r, k.g, k.b) - least(k.r, k.g, k.b) AS croma FROM canais k
), bruto AS (
  SELECT m.*, CASE WHEN m.croma = 0 THEN 0
                   WHEN m.mx = m.r THEN (60 * (m.g - m.b))::float8 / m.croma
                   WHEN m.mx = m.g THEN (60 * (m.b - m.r))::float8 / m.croma + 120
                   ELSE (60 * (m.r - m.g))::float8 / m.croma + 240 END AS v
    FROM croma m
), matiz AS (
  SELECT u.*, CASE WHEN u.v < 0 THEN u.v + 360 ELSE u.v END AS matiz FROM bruto u
), familia AS (
  SELECT f.*, CASE WHEN f.h IS NULL OR f.croma < 39 THEN NULL
                   WHEN f.matiz >= 345 OR f.matiz < 15 THEN 'vermelho'
                   WHEN f.matiz < 70 THEN 'ambar'
                   WHEN f.matiz < 165 THEN 'verde'
                   WHEN f.matiz < 180 THEN 'verde-agua' END AS familia
    FROM matiz f
), de_para ("familia", "cor_nova", "nome_cor") AS (
  VALUES ('vermelho', '#BE185D', 'Rosa'), ('ambar', '#A21CAF', 'Fúcsia'), ('verde', '#0E7490', 'Petróleo'), ('verde-agua', '#1E3A8A', 'Marinho')
), final AS (
  SELECT fa."id", fa."empresa_id", fa."nome", fa."ativo", fa."cor", fa.familia, dp."cor_nova", dp."nome_cor",
         lower(coalesce(dp."cor_nova", btrim(fa."cor"))) AS cor_final
    FROM familia fa LEFT JOIN de_para dp ON dp."familia" = fa.familia
)
SELECT e."nome" AS empresa, f."nome" AS tipo, f."ativo", f."cor" AS cor_antiga, f.familia, f."cor_nova", f."nome_cor",
       (SELECT count(*) FROM "atividades_os" a WHERE a."tipo_os_id" = f."id") AS atividades,
       (SELECT string_agg(o."nome", ', ' ORDER BY o."nome") FROM final o
         WHERE o."empresa_id" = f."empresa_id" AND o."id" <> f."id" AND o."ativo" AND o.cor_final = f.cor_final) AS mesma_cor_que
  FROM final f
  JOIN "empresas" e ON e."id" = f."empresa_id"
 WHERE f."cor_nova" IS NOT NULL
 ORDER BY e."nome", f."nome";
