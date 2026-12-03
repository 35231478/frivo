-- ANOTAÇÕES 03/12 — ORÇAMENTO E TABELAS DE PREÇO: "Disponível para" no serviço e no produto. Docs:
-- docs/anotacoes-03-12-orcamento-tabelas.md.
--
--   Coluna NOVA "tabela_exclusiva_id" em "servicos" e em "produtos" (nasce NULA em todas as linhas).
--   NULA = disponível para TODOS os clientes (o catálogo geral — exatamente como hoje).
--   Preenchida = o item é "exclusivo da tabela X": nos seletores de item (orçamento, OS, contrato, medição) só os
--   clientes ligados àquela tabela de preço o veem. Apagar a tabela devolve o item ao catálogo geral (ON DELETE SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE INDEX IF NOT EXISTS e a chave estrangeira só
-- se ainda não existe. Nenhum UPDATE/DELETE, nenhum dado muda: com a coluna nula, todo item continua no catálogo geral.
-- Marcar os itens importados (SECULT, HPM, SSP) é o SQL OPCIONAL, separado, que o dono aprova:
--   docs/sql-opcional/tabela-preco-itens-exclusivos-termofrio.sql
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql

BEGIN;

ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "tabela_exclusiva_id" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "tabela_exclusiva_id" TEXT;

CREATE INDEX IF NOT EXISTS "servicos_tabela_exclusiva_id_idx" ON "servicos"("tabela_exclusiva_id");
CREATE INDEX IF NOT EXISTS "produtos_tabela_exclusiva_id_idx" ON "produtos"("tabela_exclusiva_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'servicos_tabela_exclusiva_id_fkey' AND conrelid = to_regclass('"servicos"')
  ) THEN
    ALTER TABLE "servicos" ADD CONSTRAINT "servicos_tabela_exclusiva_id_fkey"
      FOREIGN KEY ("tabela_exclusiva_id") REFERENCES "tabelas_preco"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'produtos_tabela_exclusiva_id_fkey' AND conrelid = to_regclass('"produtos"')
  ) THEN
    ALTER TABLE "produtos" ADD CONSTRAINT "produtos_tabela_exclusiva_id_fkey"
      FOREIGN KEY ("tabela_exclusiva_id") REFERENCES "tabelas_preco"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
