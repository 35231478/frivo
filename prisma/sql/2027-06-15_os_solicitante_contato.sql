-- PORTAL DO CLIENTE, ACESSOS POR LOCAL: cada chamado guarda quem abriu. Proposta aprovada no #607 (Parte 2, item h) e a
-- decisão do Edione sobre os achados PC2-16 e PC2-17 da varredura de 17/12 (docs/varredura/portal-cliente-17-12.md).
--
--   "ordens_servico"."solicitante_contato"  o telefone e o e-mail que a pessoa digitou ao abrir o chamado (ou pedir
--                                            orçamento) pela página do QR Code sem login. Vazio nos chamados de hoje:
--                                            eles continuam com esses dados só na descrição, como estão.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-15_os_solicitante_contato.sql

BEGIN;

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "solicitante_contato" TEXT;

COMMIT;
