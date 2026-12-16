-- PLANO DE CATEGORIAS, PR 2: DADOS. NÃO É ADITIVO: tem INSERT e UPDATE. Só roda com o OK do Edione.
--
-- Roda DEPOIS do aditivo (prisma/sql/2027-05-17_plano_categorias.sql). Nada aqui é obrigatório: sem este arquivo
-- o sistema funciona igual, com as categorias atuais em "A classificar" (valem nos dois lados) e a conta de contrato
-- pegando a categoria ativa "Contrato", como hoje. Este arquivo só adianta o trabalho que se faria na tela.
-- Antes de rodar, dá para ver o que muda, empresa por empresa, com o script só de leitura:
--   DATABASE_URL=… npx vite-node --config vitest.config.ts scripts/financeiro/categorias-uso.ts
--
-- 1. INSERT: grava como configuração a regra de hoje: a operação CONTRATO usa a categoria ATIVA chamada exatamente
--    "Contrato" (a mais antiga) de cada empresa que tem uma. ON CONFLICT DO NOTHING: não troca o que alguém já
--    configurou.
-- 2. UPDATE: classifica as categorias SEM tipo pelo uso, a mesma sugestão da aba "A classificar":
--      usada só em receita (contas a receber)                                    → RECEITA
--      usada só em despesa (contas a pagar, recorrências do pagar, notas de compra,
--        fornecedor com categoria padrão, mapa das despesas de campo)             → DESPESA
--    Usada nos dois lados, sem uso e grupos ficam como estão ("A classificar"), para decidir na tela.
--    Só grava o tipo: o nome, o grupo e as contas não mudam.
--
-- IDEMPOTENTE: rodar de novo não muda nada (o INSERT não sobrescreve; o UPDATE só pega categoria sem tipo).
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-17_plano_categorias_dados.sql

BEGIN;

-- 1. A regra de hoje gravada como configuração: CONTRATO → a categoria ativa "Contrato" mais antiga da empresa
INSERT INTO "categorias_padrao" ("id", "empresa_id", "operacao", "categoria_id", "atualizado_em")
SELECT DISTINCT ON (c."empresa_id")
       'padrao_contrato_' || c."empresa_id", c."empresa_id", 'CONTRATO', c."id", CURRENT_TIMESTAMP
  FROM "categorias_financeiras" c
 WHERE c."nome" = 'Contrato' AND c."ativo" = true AND NOT c."grupo" AND (c."tipo" IS NULL OR c."tipo" = 'RECEITA')
 ORDER BY c."empresa_id", c."criado_em" ASC, c."id" ASC
ON CONFLICT ("empresa_id", "operacao") DO NOTHING;

-- 2. Classifica pelo uso as categorias sem tipo que só aparecem de um lado
WITH uso AS (
  SELECT c."id",
         EXISTS (SELECT 1 FROM "contas_receber" x WHERE x."categoria_id" = c."id") AS "receita",
         (EXISTS (SELECT 1 FROM "contas_pagar" x WHERE x."categoria_id" = c."id")
          OR EXISTS (SELECT 1 FROM "contas_pagar_recorrencias" x WHERE x."categoria_id" = c."id")
          OR EXISTS (SELECT 1 FROM "notas_compra" x WHERE x."categoria_id" = c."id")
          OR EXISTS (SELECT 1 FROM "fornecedores" x WHERE x."categoria_padrao_id" = c."id")
          OR EXISTS (SELECT 1 FROM "configuracoes" g
                       CROSS JOIN LATERAL jsonb_each_text(
                         CASE WHEN jsonb_typeof(g."despesas_campo_categorias"::jsonb) = 'object'
                              THEN g."despesas_campo_categorias"::jsonb ELSE '{}'::jsonb END) m
                      WHERE g."empresa_id" = c."empresa_id" AND m."value" = c."id")) AS "despesa"
    FROM "categorias_financeiras" c
   WHERE c."tipo" IS NULL AND NOT c."grupo"
)
UPDATE "categorias_financeiras" c
   SET "tipo" = CASE WHEN u."receita" THEN 'RECEITA' ELSE 'DESPESA' END
  FROM uso u
 WHERE u."id" = c."id" AND u."receita" <> u."despesa";

COMMIT;
