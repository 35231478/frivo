-- QA-38: o PRODUTO AVULSO da OS (item do catálogo, fora de um serviço, que controla estoque) passa a entrar na separação
-- e a baixar o estoque no consumo. O Frivo grava, para cada item desses, o material dele em "os_materiais". Este SQL faz o
-- mesmo para os itens que já existem nas OS ainda abertas:
--
--   "os_materiais"  (INSERT)  um material por item de produto avulso sem material, com a quantidade e o preço do item.
--
-- Entram só as OS que não estão concluídas, faturadas nem canceladas, de empresas com o módulo Estoque ligado. Ficam de
-- fora a peça que veio de um serviço, o material lançado em campo e o produto que já saiu do estoque por uma venda sem OS.
-- Nenhum saldo muda por causa deste SQL: o produto aparece em "A separar" e só sai do estoque quando for separado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só INSERT do que falta. Nenhum UPDATE, DELETE ou mudança de tabela.
-- OPCIONAL: sem ele o Frivo funciona, e os itens antigos continuam listados como "fora da separação".
--
-- Não usa `prisma migrate`.
--
-- Rodar DEPOIS do deploy, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_os_produto_avulso_na_separacao.sql

BEGIN;

INSERT INTO "os_materiais" (
  "id", "ordem_servico_id", "os_item_id", "produto_id", "descricao", "unidade", "comportamento",
  "quantidade", "quantidade_padrao", "valor_venda_unit", "origem", "ordem"
)
SELECT
  'avu' || replace(gen_random_uuid()::text, '-', ''), i."ordem_servico_id", i."id", p."id", p."nome", COALESCE(NULLIF(p."unidade", ''), 'un'), 'VENDA_A_PARTE',
  i."quantidade", i."quantidade", i."valor_unitario", 'AVULSO', 0
FROM "os_itens_orcamento" i
JOIN "ordens_servico" o ON o."id" = i."ordem_servico_id"
JOIN "produtos" p ON p."id" = i."produto_id" AND p."empresa_id" = o."empresa_id"
WHERE i."tipo" = 'PRODUTO' AND i."material_id" IS NULL AND i."material_campo_id" IS NULL AND i."executado" = false
  AND i."quantidade" > 0 AND p."controla_estoque"
  AND o."status"::text NOT IN ('CONCLUIDA', 'FATURADA', 'CANCELADA')
  AND NOT EXISTS (SELECT 1 FROM "os_materiais" m WHERE m."os_item_id" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "empresa_modulos" em WHERE em."empresa_id" = o."empresa_id" AND em."modulo" = 'estoque' AND em."ativo" = false)
  AND NOT EXISTS (
    SELECT 1 FROM "movimentacoes_estoque" e
    WHERE e."empresa_id" = o."empresa_id" AND e."produto_id" = p."id" AND e."ref_id" = 'venda:orc:' || o."orcamento_origem_id"
  );

COMMIT;
