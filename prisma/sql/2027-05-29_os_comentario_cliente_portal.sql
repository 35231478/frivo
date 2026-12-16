-- OS IGUAL AO FIELD, PARTE 16 (docs/os-field/cliques.md, pendência 6): O CLIENTE RESPONDE PELO PORTAL.
--
--   "os_comentarios_externos"."do_cliente"           true = o comentário foi escrito pelo cliente, no portal
--   "os_comentarios_externos"."contato_cliente_id"   o contato do portal que escreveu (vazio nos da equipe)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, o índice IF NOT EXISTS e a FK
-- guardada por conname. Nenhum INSERT, nenhum UPDATE: os comentários de antes ficam como da equipe (false), que é o
-- que eles são. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-29_os_comentario_cliente_portal.sql

BEGIN;

ALTER TABLE "os_comentarios_externos" ADD COLUMN IF NOT EXISTS "do_cliente" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "os_comentarios_externos" ADD COLUMN IF NOT EXISTS "contato_cliente_id" TEXT;

CREATE INDEX IF NOT EXISTS "os_comentarios_externos_contato_cliente_id_idx" ON "os_comentarios_externos"("contato_cliente_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentarios_externos_contato_cliente_id_fkey') THEN
    ALTER TABLE "os_comentarios_externos" ADD CONSTRAINT "os_comentarios_externos_contato_cliente_id_fkey"
      FOREIGN KEY ("contato_cliente_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
