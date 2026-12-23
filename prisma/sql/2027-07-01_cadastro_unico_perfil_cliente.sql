-- CADASTRO ÚNICO, TELA ÚNICA (decisão do Edione, 22/12): Clientes e fornecedores numa lista só, com as etiquetas
-- Cliente e Fornecedor, que se marcam e se desmarcam sem apagar nada.
--
--   "clientes"."perfil_cliente"         (BOOLEAN, padrão true)  a etiqueta Cliente do cadastro
--   "fornecedores"."perfil_fornecedor"  (BOOLEAN, padrão true)  a etiqueta Fornecedor do cadastro
--
-- Com o padrão true, todo cadastro de hoje continua como está: quem está em Clientes continua Cliente e quem está em
-- Fornecedores continua Fornecedor. Desmarcar a etiqueta só muda esta coluna (o cadastro, as contas e o histórico
-- ficam). A coluna "perfil_transportadora" (2027-06-30) fica no banco, sem uso na tela.
--
-- ADITIVO e IDEMPOTENTE: só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, UPDATE ou DELETE; nenhum dado copiado.
-- No PostgreSQL 11 ou mais novo, ADD COLUMN com padrão constante não reescreve a tabela.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-01_cadastro_unico_perfil_cliente.sql

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "perfil_cliente" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "perfil_fornecedor" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
