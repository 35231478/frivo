-- ESTOQUE — LISTA COM UMA INFORMAÇÃO POR COLUNA (ANOTAÇÕES 02/12).
--
--   "produtos": duas colunas novas, opcionais e vazias em toda linha existente:
--     "codigo_origem" (TEXT)  o código do produto no sistema anterior (ex.: o "Cód. Field"), só para consulta e busca;
--     "local_estoque" (TEXT)  onde o produto fica guardado (ex.: "Almoxarifado · prateleira B3").
--   Vazias = nada muda (a lista mostra "—"). Preencher: Configurações › Produtos (cadastro) ou a planilha de produtos
--   (exportar → preencher as colunas codigo_origem e local_estoque → importar).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, sem padrão e sem NOT NULL. Nenhuma
-- linha existente é alterada; nenhuma tabela nova; nenhum índice; nenhum enum; nenhum perfil. Não usa `prisma migrate`.
-- (O custo médio da lista é calculado do razão na hora: não grava nada.)
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-02_estoque_lista.sql

BEGIN;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "codigo_origem" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "local_estoque" TEXT;

COMMIT;
