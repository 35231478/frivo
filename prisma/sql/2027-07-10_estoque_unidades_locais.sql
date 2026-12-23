-- ESTOQUE (padrão Conta Azul, linhas 571 a 602): unidades de medida, locais de estoque e a transferência entre locais.
--
--   "unidades_medida" (nova)            as unidades da empresa (sigla e nome); o produto continua gravando a sigla
--   "locais_estoque" (nova)             os locais da empresa: nome, descrição, situação e qual é o padrão
--      "principal"                      o local que guarda tudo o que não tem local escrito (os lançamentos de hoje)
--   "estoque_transferencias_locais"     (nova) a transferência entre dois locais; o saldo da empresa não muda
--   "estoque_transferencias" (coluna nova)
--      "local_id"                       o local de onde saiu (ou para onde voltou) o material do veículo; vazio = o principal
--
--   As linhas de "movimentacoes_estoque" não mudam: o local entra na coluna "local_id", que já existe. Vazio = o principal.
--   O Almoxarifado (principal e padrão) e as unidades da lista de hoje nascem sozinhos no primeiro uso, pelo sistema.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE/ADD … IF NOT EXISTS e FKs guardadas por conrelid.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum saldo muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-10_estoque_unidades_locais.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "unidades_medida" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "sigla" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unidades_medida_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "unidades_medida_empresa_id_sigla_key"
    ON "unidades_medida" ("empresa_id", "sigla");

CREATE TABLE IF NOT EXISTS "locais_estoque" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "padrao" BOOLEAN NOT NULL DEFAULT false,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locais_estoque_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "locais_estoque_empresa_id_nome_key"
    ON "locais_estoque" ("empresa_id", "nome");
-- Um principal por empresa
CREATE UNIQUE INDEX IF NOT EXISTS "locais_estoque_principal_key"
    ON "locais_estoque" ("empresa_id") WHERE "principal";

CREATE TABLE IF NOT EXISTS "estoque_transferencias_locais" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "de_local_id" TEXT NOT NULL,
    "para_local_id" TEXT NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "observacao" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estoque_transferencias_locais_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "estoque_transferencias_locais_empresa_id_data_idx"
    ON "estoque_transferencias_locais" ("empresa_id", "data");
CREATE INDEX IF NOT EXISTS "estoque_transferencias_locais_produto_id_idx"
    ON "estoque_transferencias_locais" ("produto_id");
CREATE INDEX IF NOT EXISTS "estoque_transferencias_locais_de_local_id_idx"
    ON "estoque_transferencias_locais" ("de_local_id");
CREATE INDEX IF NOT EXISTS "estoque_transferencias_locais_para_local_id_idx"
    ON "estoque_transferencias_locais" ("para_local_id");

ALTER TABLE "estoque_transferencias"
    ADD COLUMN IF NOT EXISTS "local_id" TEXT;

DO $$
DECLARE
    fk RECORD;
BEGIN
    FOR fk IN SELECT * FROM (VALUES
        ('unidades_medida', 'empresa_id', 'empresas', 'CASCADE'),
        ('locais_estoque', 'empresa_id', 'empresas', 'CASCADE'),
        ('estoque_transferencias_locais', 'empresa_id', 'empresas', 'CASCADE'),
        ('estoque_transferencias_locais', 'produto_id', 'produtos', 'CASCADE'),
        ('estoque_transferencias_locais', 'de_local_id', 'locais_estoque', 'NO ACTION'),
        ('estoque_transferencias_locais', 'para_local_id', 'locais_estoque', 'NO ACTION')
    ) AS t(tabela, coluna, alvo, regra)
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = fk.tabela || '_' || fk.coluna || '_fkey' AND conrelid = to_regclass(quote_ident(fk.tabela))
        ) THEN
            EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I ("id") ON DELETE %s ON UPDATE CASCADE',
                fk.tabela, fk.tabela || '_' || fk.coluna || '_fkey', fk.coluna, fk.alvo, fk.regra);
        END IF;
    END LOOP;
END $$;

COMMIT;
