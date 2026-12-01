-- METROS DE LINHA no orçamento e na OS (ESTOQUE-CONTAGEM, parte 3).
--
--   "kits_material": "comprimento_padrao" (o comprimento que o kit cobre, ex.: 3 m) e "valor_metro_adicional" (o que o
--     serviço soma por metro a mais, ex.: R$ 150,00). Opcionais e vazias: kit sem comprimento é como sempre.
--   "kit_material_itens": "escala_comprimento" (o item acompanha os metros) e "arredonda_cima" (arredonda para cima em
--     unidade inteira), ambas false em toda linha existente.
--   "orcamento_servicos" e "os_itens_orcamento": "metros_linha", "metros_padrao", "valor_metro_adicional" — vazias.
--   "orcamento_materiais" e "os_materiais": "escala_comprimento", "arredonda_cima" (false), "quantidade_por_metro"
--     (vazia) e "alterado_mao" (false).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS; as booleanas com padrão false (as
-- linhas existentes ficam com false, que é o comportamento de sempre); as outras sem padrão e opcionais. Nenhuma tabela
-- nova, nenhum enum, nenhum UPDATE, nenhum perfil. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), DEPOIS de 2027-03-27_produto_unidade_uso.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-28_metros_de_linha.sql

BEGIN;

ALTER TABLE "kits_material" ADD COLUMN IF NOT EXISTS "comprimento_padrao" DECIMAL(10,2);
ALTER TABLE "kits_material" ADD COLUMN IF NOT EXISTS "valor_metro_adicional" DECIMAL(12,2);

ALTER TABLE "kit_material_itens" ADD COLUMN IF NOT EXISTS "escala_comprimento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "kit_material_itens" ADD COLUMN IF NOT EXISTS "arredonda_cima" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "orcamento_servicos" ADD COLUMN IF NOT EXISTS "metros_linha" DECIMAL(10,2);
ALTER TABLE "orcamento_servicos" ADD COLUMN IF NOT EXISTS "metros_padrao" DECIMAL(10,2);
ALTER TABLE "orcamento_servicos" ADD COLUMN IF NOT EXISTS "valor_metro_adicional" DECIMAL(12,2);

ALTER TABLE "orcamento_materiais" ADD COLUMN IF NOT EXISTS "escala_comprimento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orcamento_materiais" ADD COLUMN IF NOT EXISTS "arredonda_cima" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orcamento_materiais" ADD COLUMN IF NOT EXISTS "quantidade_por_metro" DECIMAL(14,6);
ALTER TABLE "orcamento_materiais" ADD COLUMN IF NOT EXISTS "alterado_mao" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "os_itens_orcamento" ADD COLUMN IF NOT EXISTS "metros_linha" DECIMAL(10,2);
ALTER TABLE "os_itens_orcamento" ADD COLUMN IF NOT EXISTS "metros_padrao" DECIMAL(10,2);
ALTER TABLE "os_itens_orcamento" ADD COLUMN IF NOT EXISTS "valor_metro_adicional" DECIMAL(12,2);

ALTER TABLE "os_materiais" ADD COLUMN IF NOT EXISTS "escala_comprimento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "os_materiais" ADD COLUMN IF NOT EXISTS "arredonda_cima" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "os_materiais" ADD COLUMN IF NOT EXISTS "quantidade_por_metro" DECIMAL(14,6);
ALTER TABLE "os_materiais" ADD COLUMN IF NOT EXISTS "alterado_mao" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
