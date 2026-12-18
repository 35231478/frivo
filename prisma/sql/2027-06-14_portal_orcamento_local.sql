-- PORTAL DO CLIENTE, ACESSOS POR LOCAL: o orçamento do local. Proposta aprovada no #607 (Parte 2, item f, e Parte 3) e
-- a decisão do Edione sobre os achados PC2-16 e PC2-17 da varredura de 17/12 (docs/varredura/portal-cliente-17-12.md).
--
--   "clientes"."portal_local_aprova_orcamento"  o Usuário de local aprova o orçamento do local dele pelo portal.
--                                                Desligado em todos os clientes: só o Administrador aprova.
--   "orcamentos"."aprovado_por_contato_id"       o acesso do portal com que o orçamento foi aprovado (o contato que
--                                                estava logado no portal na hora). Vazio = aprovado sem login.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nada
-- muda para os clientes de hoje. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do 2027-06-12_portal_limite_acessos.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-14_portal_orcamento_local.sql

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "portal_local_aprova_orcamento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "aprovado_por_contato_id" TEXT;

COMMIT;
