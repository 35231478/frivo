-- PROJETOS / OBRAS — O-5 (PR B): as obras no portal do cliente.
--
--   "projeto_documentos" (1 coluna nova): "visivel_cliente" — o contato do cliente vê e baixa o documento no portal.
--   Padrão: não. O documento que já existe continua invisível ao cliente: nada muda nele.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma coluna nova com padrão. Nada
-- existente é removido nem alterado; nenhuma linha muda de valor; nenhum perfil e nenhuma permissão do portal são
-- tocados. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (a tabela "projeto_documentos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-23_projetos_o5_portal.sql

BEGIN;

ALTER TABLE "projeto_documentos" ADD COLUMN IF NOT EXISTS "visivel_cliente" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
