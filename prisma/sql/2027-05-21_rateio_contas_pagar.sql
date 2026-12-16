-- RATEIO DA DESPESA, P3 do contas a pagar (docs/contas-pagar/p3-rateio.md): o mesmo rateio do receber
-- (2027-05-20_rateio_contas_receber.sql), do lado da conta a pagar.
--
--   "conta_pagar_rateios" (nova)          uma linha por categoria da conta: valor, % do valor da conta e a ordem da
--                                         tela. A soma das linhas é o valor da conta. Categoria não repete na conta.
--   "conta_pagar_rateio_centros" (nova)   o valor da linha dividido entre centros de custo (centro, valor e % da
--                                         linha). Centro não repete na linha.
--
--   FKs: empresa e conta (e a linha, nos centros) em CASCADE; categoria e centro de custo em RESTRICT.
--
-- A conta com rateio continua guardando em "contas_pagar"."categoria_id" e "centro_custo_id" os da maior linha (no
-- empate, a primeira). Sem rateio, nada muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: as duas tabelas nascem vazias e nenhuma conta muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-21_rateio_contas_pagar.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conta_pagar_rateios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_pagar_id" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "percentual" DECIMAL(7,4) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "conta_pagar_rateios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "conta_pagar_rateios_conta_pagar_id_categoria_id_key"
    ON "conta_pagar_rateios" ("conta_pagar_id", "categoria_id");
CREATE INDEX IF NOT EXISTS "conta_pagar_rateios_categoria_id_idx"
    ON "conta_pagar_rateios" ("categoria_id");

CREATE TABLE IF NOT EXISTS "conta_pagar_rateio_centros" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "rateio_id" TEXT NOT NULL,
    "centro_custo_id" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "percentual" DECIMAL(7,4) NOT NULL,

    CONSTRAINT "conta_pagar_rateio_centros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "conta_pagar_rateio_centros_rateio_id_centro_custo_id_key"
    ON "conta_pagar_rateio_centros" ("rateio_id", "centro_custo_id");
CREATE INDEX IF NOT EXISTS "conta_pagar_rateio_centros_centro_custo_id_idx"
    ON "conta_pagar_rateio_centros" ("centro_custo_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateios"') AND conname = 'conta_pagar_rateios_empresa_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateios"
            ADD CONSTRAINT "conta_pagar_rateios_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateios"') AND conname = 'conta_pagar_rateios_conta_pagar_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateios"
            ADD CONSTRAINT "conta_pagar_rateios_conta_pagar_id_fkey"
            FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateios"') AND conname = 'conta_pagar_rateios_categoria_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateios"
            ADD CONSTRAINT "conta_pagar_rateios_categoria_id_fkey"
            FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateio_centros"') AND conname = 'conta_pagar_rateio_centros_empresa_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateio_centros"
            ADD CONSTRAINT "conta_pagar_rateio_centros_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateio_centros"') AND conname = 'conta_pagar_rateio_centros_rateio_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateio_centros"
            ADD CONSTRAINT "conta_pagar_rateio_centros_rateio_id_fkey"
            FOREIGN KEY ("rateio_id") REFERENCES "conta_pagar_rateios" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_pagar_rateio_centros"') AND conname = 'conta_pagar_rateio_centros_centro_custo_id_fkey') THEN
        ALTER TABLE "conta_pagar_rateio_centros"
            ADD CONSTRAINT "conta_pagar_rateio_centros_centro_custo_id_fkey"
            FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
