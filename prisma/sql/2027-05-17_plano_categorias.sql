-- PLANO DE CATEGORIAS, PR 2 (docs/contas-receber/proposta.md, Parte 1, seção 1.5): receita e despesa com planos
-- separados, grupos numerados e categorias dentro, e as categorias padrão de cada operação.
--
--   "categorias_financeiras"."tipo"      TEXT         RECEITA ou DESPESA; vazio = "A classificar"
--   "categorias_financeiras"."grupo"     BOOLEAN      a linha é um grupo do plano ("3.01 …"), não uma categoria
--   "categorias_financeiras"."grupo_id"  TEXT         o grupo da categoria (FK para a própria tabela, RESTRICT)
--   "categorias_financeiras"."codigo"    VARCHAR(20)  o número do grupo ("3.01")
--   índice ("empresa_id", "tipo")                     os seletores de receita e de despesa
--   CHECK tipo IN ('RECEITA', 'DESPESA')
--   "categorias_padrao" (nova)                        a categoria que entra sozinha em cada operação
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, CREATE … IF NOT EXISTS e
-- constraints guardadas por conrelid. Nenhum INSERT, nenhum UPDATE: as categorias que já existem ficam com tipo vazio
-- ("A classificar", valem nos dois lados) e fora de grupo; nenhuma categoria muda, nenhuma conta muda.
--
-- Os dados ficam num arquivo SEPARADO, que só roda com o OK do Edione:
-- prisma/sql/2027-05-17_plano_categorias_dados.sql. Sem ele, o sistema funciona igual: a conta de contrato continua
-- pegando a categoria ativa "Contrato" (lib/financeiro/plano-categorias-server.ts, enquanto a empresa não grava
-- nenhuma categoria padrão).
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-17_plano_categorias.sql

BEGIN;

ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "grupo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "grupo_id" TEXT;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "codigo" VARCHAR(20);

CREATE INDEX IF NOT EXISTS "categorias_financeiras_empresa_id_tipo_idx"
    ON "categorias_financeiras" ("empresa_id", "tipo");

CREATE TABLE IF NOT EXISTS "categorias_padrao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "operacao" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categorias_padrao_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "categorias_padrao_empresa_id_operacao_key"
    ON "categorias_padrao" ("empresa_id", "operacao");
CREATE INDEX IF NOT EXISTS "categorias_padrao_categoria_id_idx"
    ON "categorias_padrao" ("categoria_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"categorias_financeiras"') AND conname = 'categorias_financeiras_tipo_check') THEN
        ALTER TABLE "categorias_financeiras"
            ADD CONSTRAINT "categorias_financeiras_tipo_check" CHECK ("tipo" IS NULL OR "tipo" IN ('RECEITA', 'DESPESA'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"categorias_financeiras"') AND conname = 'categorias_financeiras_grupo_id_fkey') THEN
        ALTER TABLE "categorias_financeiras"
            ADD CONSTRAINT "categorias_financeiras_grupo_id_fkey"
            FOREIGN KEY ("grupo_id") REFERENCES "categorias_financeiras" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"categorias_padrao"') AND conname = 'categorias_padrao_empresa_id_fkey') THEN
        ALTER TABLE "categorias_padrao"
            ADD CONSTRAINT "categorias_padrao_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"categorias_padrao"') AND conname = 'categorias_padrao_categoria_id_fkey') THEN
        ALTER TABLE "categorias_padrao"
            ADD CONSTRAINT "categorias_padrao_categoria_id_fkey"
            FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
