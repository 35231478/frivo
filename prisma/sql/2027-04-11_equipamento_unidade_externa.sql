-- LEVA TESTE DE CAMPO 05/12 — T3 (17): a UNIDADE EXTERNA (condensadora) do equipamento, sempre OPCIONAL.
--
--   "equipamentos" (tabela existente) ganha colunas NOVAS, todas anuláveis e sem padrão:
--     - split 1 para 1: os dados da unidade externa ficam no MESMO cadastro da interna
--         "externa_marca", "externa_modelo", "externa_numero_serie", "externa_local"
--     - multi-split / VRF: a condensadora é um equipamento próprio e cada evaporadora aponta para ela
--         "ligada_a_id" (auto-referência a "equipamentos"."id"), com índice. Se a condensadora for apagada, as
--         internas ficam soltas (ON DELETE SET NULL) — nunca some uma interna por causa dela.
--   As linhas que já existem ficam com NULL em tudo: nada muda nelas (a chave estrangeira só olha o que não é NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-11_equipamento_unidade_externa.sql

BEGIN;

ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_marca" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_modelo" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_numero_serie" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_local" TEXT;
ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "ligada_a_id" TEXT;

-- A ficha da condensadora lista as internas ligadas a ela
CREATE INDEX IF NOT EXISTS "equipamentos_ligada_a_id_idx" ON "equipamentos" ("ligada_a_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamentos_ligada_a_id_fkey' AND conrelid = to_regclass('equipamentos')) THEN
    ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_ligada_a_id_fkey" FOREIGN KEY ("ligada_a_id") REFERENCES "equipamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
