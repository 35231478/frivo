-- P-14 (aprovada pelo Edione em 08/12): COR DO TIPO DE OS SEM VERDE, VERMELHO E ÂMBAR. UPDATE DE DADO EXISTENTE.
--
-- NÃO RODA SOZINHO e não faz parte das migrações: roda à mão, só depois de o Edione ver o número de tipos afetados
-- no 2027-05-06_tipo_os_cor_paleta_conferir.sql. Ordem:
--   1. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_tipo_os_cor_paleta_conferir.sql   (antes)
--   2. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_tipo_os_cor_paleta_aplicar.sql
--      (o psql mostra "UPDATE n": n é o mesmo "(total)" da consulta 1 do passo 1)
--   3. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_tipo_os_cor_paleta_conferir.sql   (depois: total 0)
--
-- O que faz: troca a coluna "cor" de "tipos_os" SÓ nas linhas em que a cor gravada é verde, verde-água, vermelha ou
-- âmbar, pelo de-para abaixo (a mesma regra de lib/os/cor-tipo-os.ts, que o app já usa para mostrar o tipo antigo).
-- Vale para tipos ativos e inativos, de todas as empresas. Nenhuma outra coluna, nenhuma outra tabela, nenhum DELETE,
-- nenhum tipo criado. Rodar de novo não muda nada (as cores novas não são de nenhuma família proibida).
--
-- De-para (cor antiga → cor nova), pelo matiz da cor gravada (graus, HSL):
--   vermelho    de 345 a 15    → #BE185D (Rosa)       ex.: #ef4444, #B42318, #dc2626
--   âmbar       de 15 a 70     → #A21CAF (Fúcsia)     ex.: #f59e0b, #B45309, #A16207, #f97316
--   verde       de 70 a 165    → #0E7490 (Petróleo)   ex.: #22c55e, #15803D, #10b981
--   verde-água  de 165 a 180   → #1E3A8A (Marinho)    ex.: #0d9488, #14b8a6, #0F766E
--   cinza (maior canal menos o menor abaixo de 39), outro matiz ou texto que não é cor: fica como está.
--
-- Para desfazer: não há volta automática (a cor antiga não fica guardada). Antes de rodar, guarde a consulta 2 do
-- conferir (empresa, tipo, cor_antiga): ela é o de-para inverso.

BEGIN;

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
), de_para ("familia", "cor_nova") AS (
  VALUES ('vermelho', '#BE185D'), ('ambar', '#A21CAF'), ('verde', '#0E7490'), ('verde-agua', '#1E3A8A')
)
UPDATE "tipos_os" t
   SET "cor" = dp."cor_nova"
  FROM familia fa
  JOIN de_para dp ON dp."familia" = fa.familia
 WHERE t."id" = fa."id";

COMMIT;
