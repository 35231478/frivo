-- CONFIGURAR CONCILIAÇÃO › PREFERÊNCIAS (docs/fluxo-extrato/proposta.md, Parte 7, PR F10), por empresa. Arquivo
-- separado das tabelas da conciliação, como diz a proposta.
--
-- O que entra (tudo ADITIVO; uma tabela nova e vazia; nenhum UPDATE):
--   "conciliacao_preferencias": uma linha por empresa, com as duas chaves do Conta Azul: correspondência exata
--   (mesmo valor e mesma data) e correspondência aproximada (mesmo valor, até 5 dias antes ou depois). Sem linha,
--   as duas valem ligadas: nenhuma empresa precisa de dado novo.
--
-- IDEMPOTENTE: IF NOT EXISTS na tabela; chaves guardadas por conrelid. Roda antes do merge, depois de
-- 2027-05-21_conciliacao_bancaria.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-21_conciliacao_preferencias.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conciliacao_preferencias" (
    "empresa_id" TEXT NOT NULL,
    "exata" BOOLEAN NOT NULL DEFAULT true,
    "aproximada" BOOLEAN NOT NULL DEFAULT true,
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "conciliacao_preferencias_pkey" PRIMARY KEY ("empresa_id")
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacao_preferencias"') AND conname = 'conciliacao_preferencias_empresa_id_fkey') THEN
        ALTER TABLE "conciliacao_preferencias" ADD CONSTRAINT "conciliacao_preferencias_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacao_preferencias"') AND conname = 'conciliacao_preferencias_atualizado_por_id_fkey') THEN
        ALTER TABLE "conciliacao_preferencias" ADD CONSTRAINT "conciliacao_preferencias_atualizado_por_id_fkey"
            FOREIGN KEY ("atualizado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
