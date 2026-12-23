-- CONTRATOS, REAJUSTE DO MÊS (janeiro): percentual do índice, carta ao cliente, aceite e desfazer exato.
--
--   "contratos"."reajuste_exige_aceite"      o contrato pede o aceite do cliente antes de aplicar o reajuste (padrão: não)
--   "reajustes_contrato"."itens_antes"       os itens e o desconto antes do reajuste, para o Desfazer devolver igual
--   "reajustes_preparo"                      o preparo de cada aniversário (um por contrato × ano): o índice e o percentual
--                                            informados, a carta gerada ou enviada e o aceite do cliente
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): duas colunas e uma tabela novas. Nenhuma linha existente muda e
-- nenhum valor de contrato muda. Não usa `prisma migrate`.
--
-- Conferência (depois de rodar; só leitura):
--   SELECT count(*) AS contratos, count(*) FILTER (WHERE "reajuste_exige_aceite") AS com_aceite FROM "contratos";
--   SELECT count(*) AS preparos FROM "reajustes_preparo";
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-04_contrato_reajuste_preparo.sql

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "reajuste_exige_aceite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "reajustes_contrato" ADD COLUMN IF NOT EXISTS "itens_antes" JSONB;

CREATE TABLE IF NOT EXISTS "reajustes_preparo" (
  "id"               TEXT PRIMARY KEY,
  "empresa_id"       TEXT NOT NULL,
  "contrato_id"      TEXT NOT NULL,
  "ano_referencia"   INTEGER NOT NULL,
  "indice"           TEXT,
  "percentual"       DECIMAL(6,3),
  "carta_em"         TIMESTAMP(3),
  "carta_por_nome"   TEXT,
  "carta_email"      TEXT,
  "carta_valor_novo" DECIMAL(10,2),
  "aceite_em"        DATE,
  "aceite_nome"      TEXT,
  "aceite_por_nome"  TEXT,
  "aceite_valor_novo" DECIMAL(10,2),
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reajustes_preparo_contrato_id_fkey' AND conrelid = 'reajustes_preparo'::regclass) THEN
    ALTER TABLE "reajustes_preparo" ADD CONSTRAINT "reajustes_preparo_contrato_id_fkey"
      FOREIGN KEY ("contrato_id") REFERENCES "contratos" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "reajustes_preparo_contrato_id_ano_referencia_key" ON "reajustes_preparo" ("contrato_id", "ano_referencia");
CREATE INDEX IF NOT EXISTS "reajustes_preparo_empresa_id_idx" ON "reajustes_preparo" ("empresa_id");

COMMIT;
