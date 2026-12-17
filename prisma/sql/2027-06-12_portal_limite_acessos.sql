-- PORTAL DO CLIENTE, ACESSOS POR LOCAL (PR 3: o escritório). Proposta aprovada no #607 (Parte 2, item b, e Parte 3) e
-- a decisão do Edione sobre o achado PC2-16 da varredura de 17/12 (docs/varredura/portal-cliente-17-12.md).
--
--   "clientes"."portal_limite_acessos"   quantos acessos ao portal o cliente pode ter. VAZIO = o padrão: um por Local
--                                         ativo, mais o Administrador. Todos os clientes de hoje ficam vazios.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nenhum
-- cliente perde acesso. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do 2027-06-11_portal_acessos_por_local.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-12_portal_limite_acessos.sql

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "portal_limite_acessos" INTEGER;

COMMIT;
