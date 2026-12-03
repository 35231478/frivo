-- ISS por município (anotações de 01/12, B): a regra fiscal da cidade onde o serviço é prestado, por empresa.
-- Aditivo e idempotente (pode rodar mais de uma vez). Cria UMA tabela nova e mais nada: nenhuma coluna, linha, enum,
-- índice ou chave de tabela existente muda. Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- Regras (lib/fiscal/iss-municipio.ts):
--  - chave = "UF|nome normalizado" (sem acento, minúsculo): a mesma cidade não entra duas vezes na empresa;
--  - aliquota_iss vazia = a do serviço (ou a da empresa); iss_retido e ret_* = o que vale nesta cidade;
--  - a alíquota das retenções federais continua a do cadastro do serviço;
--  - sem a cidade na tabela, vale o cadastro do serviço (o comportamento de hoje): a tabela nasce vazia.

BEGIN;

CREATE TABLE IF NOT EXISTS "iss_municipios" (
  "id"            TEXT NOT NULL,
  "empresa_id"    TEXT NOT NULL,
  "uf"            TEXT NOT NULL,
  "cidade"        TEXT NOT NULL,
  "chave"         TEXT NOT NULL,
  "codigo_ibge"   TEXT,
  "aliquota_iss"  DECIMAL(5,2),
  "iss_retido"    BOOLEAN NOT NULL DEFAULT false,
  "ret_ir"        BOOLEAN NOT NULL DEFAULT false,
  "ret_pis"       BOOLEAN NOT NULL DEFAULT false,
  "ret_cofins"    BOOLEAN NOT NULL DEFAULT false,
  "ret_csll"      BOOLEAN NOT NULL DEFAULT false,
  "ret_inss"      BOOLEAN NOT NULL DEFAULT false,
  "observacao"    TEXT,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "iss_municipios_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "iss_municipios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "iss_municipios_empresa_id_chave_key" ON "iss_municipios"("empresa_id", "chave");

COMMIT;

-- Conferência (só leitura): a tabela existe e está vazia.
-- SELECT count(*) FROM "iss_municipios";
