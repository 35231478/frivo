-- PORTAL DO CLIENTE, ACESSOS POR LOCAL (PR 4: convite e Pessoas no portal). Proposta aprovada no #607 (Parte 2, itens c
-- e e; Parte 3) e a decisão do Edione sobre o achado PC2-16 da varredura de 17/12 (docs/varredura/portal-cliente-17-12.md).
--
--   "clientes"."portal_autogestao"                  ligada, o Administrador do cliente convida e inativa os usuários de
--                                                    local pelo portal. FALSE em todos os clientes de hoje (o padrão).
--   "contatos_cliente"."convidado_por_contato_id"   quem convidou pelo portal. Vazio = a empresa (todos os de hoje).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE: nenhum
-- cliente passa a ver "Pessoas" sem a empresa ligar. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do 2027-06-12_portal_limite_acessos.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-13_portal_pessoas.sql

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "portal_autogestao" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "contatos_cliente" ADD COLUMN IF NOT EXISTS "convidado_por_contato_id" TEXT;

COMMIT;
