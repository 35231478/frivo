-- ART MÚLTIPLA COM VÁRIOS CLIENTES (pedido do Edione, 24/12/2026): cada item da ART diz de qual cliente ele é.
--
--   "art_itens"."cliente_id"   o cliente do item. Vazio = o cliente da ART: todos os itens que já existem ficam vazios e
--                              continuam valendo como estão.
--
-- As datas por item ("inicio" e "termino") já existem. O número da ART continua único por empresa: a mesma ART entra uma
-- vez só e recebe um item por cliente, contrato ou local.
-- O cliente com item em ART não pode ser excluído (só inativado), como já é com a ART, o contrato e o PMOC.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, índice e chave guardada por conname.
-- Nenhum INSERT, UPDATE ou DELETE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-19_art_itens_cliente.sql

BEGIN;

ALTER TABLE "art_itens" ADD COLUMN IF NOT EXISTS "cliente_id" TEXT;

CREATE INDEX IF NOT EXISTS "art_itens_empresa_id_cliente_id_idx" ON "art_itens" ("empresa_id", "cliente_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'art_itens_cliente_id_fkey' AND conrelid = '"art_itens"'::regclass) THEN
    ALTER TABLE "art_itens" ADD CONSTRAINT "art_itens_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
