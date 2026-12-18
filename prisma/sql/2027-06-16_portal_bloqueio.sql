-- PORTAL DO CLIENTE, ACESSOS POR LOCAL (decisão 1 da varredura de 17/12: a aba Portal da ficha do cliente completa).
-- Proposta aprovada no #607 (Parte 3, item e: "Bloquear e desbloquear uma pessoa").
--
--   "contatos_cliente"."acesso_bloqueado_em"   quando a empresa bloqueou o acesso ao portal. Bloqueado, o contato não
--                                               entra (e a sessão aberta cai); a senha fica, a vaga continua ocupada e
--                                               o Administrador do cliente não desbloqueia. Vazio = não bloqueado
--                                               (todos os contatos de hoje).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: ninguém
-- fica bloqueado sem a empresa bloquear. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do 2027-06-13_portal_pessoas.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-16_portal_bloqueio.sql

BEGIN;

ALTER TABLE "contatos_cliente" ADD COLUMN IF NOT EXISTS "acesso_bloqueado_em" TIMESTAMP(3);

COMMIT;
