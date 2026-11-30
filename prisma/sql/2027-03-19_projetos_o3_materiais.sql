-- PROJETOS / OBRAS — O-3 (PR A): os materiais da obra — o pedido de compra e a nota de compra ligados à obra.
--
--   1. "pedidos_compra_interno" (1 coluna opcional): "projeto_id" — a obra que pediu a compra ("Solicitar compra dos
--      faltantes" da aba Materiais). O pedido que já existe fica sem obra: nada muda nele.
--   2. "notas_compra_itens" (1 coluna opcional): "projeto_id" — a obra do item da nota de compra (ligar a nota inteira
--      grava a obra em todos os itens; vincular a nota ao pedido da obra preenche os itens vinculados). O item que já
--      existe fica sem obra: nada muda nele.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): colunas novas opcionais, dois
-- índices e duas chaves estrangeiras com os nomes que o Prisma gera (ON DELETE SET NULL: apagar a obra deixa o pedido e
-- a nota sem obra). Nada existente é removido nem alterado; nenhuma linha muda; nenhum perfil é tocado. Não cria enum.
-- Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (a tabela "projetos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-19_projetos_o3_materiais.sql

BEGIN;

ALTER TABLE "pedidos_compra_interno" ADD COLUMN IF NOT EXISTS "projeto_id" TEXT;
ALTER TABLE "notas_compra_itens" ADD COLUMN IF NOT EXISTS "projeto_id" TEXT;

CREATE INDEX IF NOT EXISTS "pedidos_compra_interno_projeto_id_idx" ON "pedidos_compra_interno"("projeto_id");
CREATE INDEX IF NOT EXISTS "notas_compra_itens_projeto_id_idx" ON "notas_compra_itens"("projeto_id");

-- Chaves estrangeiras (só são criadas se ainda não existirem)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_interno_projeto_id_fkey' AND conrelid = to_regclass('"pedidos_compra_interno"')) THEN
    ALTER TABLE "pedidos_compra_interno" ADD CONSTRAINT "pedidos_compra_interno_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_compra_itens_projeto_id_fkey' AND conrelid = to_regclass('"notas_compra_itens"')) THEN
    ALTER TABLE "notas_compra_itens" ADD CONSTRAINT "notas_compra_itens_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
