-- SEG-12, parte 2 (varredura de segurança de 18/12, docs/varredura/seguranca-18-12.md): o link público vale 180 dias
-- desde o ÚLTIMO envio, renovado a cada novo envio.
--
--   "medicoes"."link_enviado_em"   o último envio do link da medição ao cliente ("data_envio" guarda o primeiro). Os
--                                   outros documentos já registram cada envio (eventos do orçamento e do pedido de
--                                   compra, envios do relatório, "enviado_em" do aceite); a medição não registrava.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum UPDATE: vazio, a medição conta
-- do "data_envio" (ou da criação), como os demais documentos. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-19_link_publico_validade.sql

BEGIN;

ALTER TABLE "medicoes" ADD COLUMN IF NOT EXISTS "link_enviado_em" TIMESTAMP(3);

COMMIT;
