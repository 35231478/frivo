-- SEG-15 (varredura de segurança de 18/12, docs/varredura/seguranca-18-12.md): o "Sair" corta o acesso na hora.
--
--   "usuarios"."sessoes_encerradas"          os logins do sistema e do app do colaborador (o nonce do login, que já
--                                             vai no token) que usaram o "Sair". O servidor recusa esses tokens na
--                                             leitura seguinte. Só os últimos 50; os outros aparelhos continuam.
--   "contatos_cliente"."sessoes_encerradas"  o mesmo, para o portal do cliente.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, com o padrão lista vazia. Nenhum
-- INSERT, nenhum UPDATE: ninguém perde a sessão por causa deste script. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-18_sair_encerra_sessao.sql

BEGIN;

ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "sessoes_encerradas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "contatos_cliente" ADD COLUMN IF NOT EXISTS "sessoes_encerradas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

COMMIT;
