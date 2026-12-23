-- NOVO CADASTRO (cliente e fornecedor), como no Conta Azul: código do cadastro, RG, data de nascimento ou de abertura e,
-- em quem existe só como fornecedor, o endereço e as informações fiscais que a pessoa preenche no mesmo formulário.
--
--   colunas novas em "clientes":
--     "codigo"           (TEXT, nulo)   código do cadastro, digitado pela pessoa
--     "rg"               (TEXT, nulo)   RG da pessoa física
--     "data_nascimento"  (DATE, nulo)   nascimento (pessoa física) ou abertura (empresa)
--   colunas novas em "fornecedores": as três acima e razao_social, celular, pais, inscricao_estadual,
--     indicador_inscricao_estadual, inscricao_municipal, cep, endereco, numero, complemento, bairro, cidade, estado e
--     codigo_ibge (todas TEXT, nulas).
--
-- Nascem vazias nos cadastros que já existem: nenhum valor é copiado, alterado ou apagado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, UPDATE ou DELETE.
--
-- Rodar ANTES do merge: o código novo lê as colunas.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-07_cadastro_completo.sql
--
-- Para desfazer: DROP COLUMN das colunas acima, nas duas tabelas.

BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "codigo" TEXT;
ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "rg" TEXT;
ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "data_nascimento" DATE;

ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "codigo" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "rg" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "data_nascimento" DATE;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "razao_social" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "celular" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "pais" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "inscricao_estadual" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "indicador_inscricao_estadual" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "inscricao_municipal" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "cep" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "endereco" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "numero" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "complemento" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "bairro" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "cidade" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "estado" TEXT;
ALTER TABLE "fornecedores" ADD COLUMN IF NOT EXISTS "codigo_ibge" TEXT;

COMMIT;
