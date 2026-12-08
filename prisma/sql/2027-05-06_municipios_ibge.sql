-- Lista nacional de municípios (IBGE) e o código IBGE nos endereços.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
--  1. Tabela nova "municipios": código IBGE (7 dígitos), nome e UF de cada município do Brasil. Dado de REFERÊNCIA,
--     global: não tem empresa. Nasce vazia; a carga é outro arquivo (2027-05-06_municipios_ibge_carga.sql).
--     "nome_busca" = o nome sem acento e em minúsculas (lib/nfse/municipio.ts › normalizarNome): o servidor acha o
--     código de "Sao Jose dos Campos"/SP por ele. O nome é único dentro da UF.
--  2. Coluna nova, opcional, "codigo_ibge" em "empresas", "clientes" e "unidades" (o endereço da empresa, do cliente e
--     de cada local). Vazia não muda nada: o código é gravado ao salvar o endereço, a partir da cidade e da UF.
--     O preenchimento dos cadastros que já existem é outro arquivo (2027-05-06_municipios_ibge_preencher.sql).
-- Nenhuma linha existente muda, e nenhuma coluna, índice ou chave existente muda. Sem chave estrangeira para
-- "municipios": o endereço continua gravando mesmo antes da carga.
-- As regras de ISS por município (iss_municipios) não mudam: continuam por empresa e nascem quando a empresa precisa.

BEGIN;

CREATE TABLE IF NOT EXISTS "municipios" (
  "codigo_ibge" VARCHAR(7) NOT NULL,
  "nome"        TEXT NOT NULL,
  "uf"          VARCHAR(2) NOT NULL,
  "nome_busca"  TEXT NOT NULL,
  CONSTRAINT "municipios_pkey" PRIMARY KEY ("codigo_ibge")
);
CREATE UNIQUE INDEX IF NOT EXISTS "municipios_uf_nome_busca_key" ON "municipios"("uf", "nome_busca");

ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "codigo_ibge" VARCHAR(7);
ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "codigo_ibge" VARCHAR(7);
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "codigo_ibge" VARCHAR(7);

COMMIT;

-- Conferência (só leitura):
-- SELECT count(*) FROM "municipios";   -- 0 até rodar a carga
-- SELECT count("codigo_ibge") FROM "clientes";   -- 0 até rodar o preenchimento
