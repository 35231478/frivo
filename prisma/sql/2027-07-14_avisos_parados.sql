-- PARAR DE RECEBER: o que o cliente desligou nos avisos opcionais por e-mail.
--
--   "avisos_parados" (tabela nova)
--      uma linha por empresa, e-mail (minúsculo) e assunto; a linha existe = o e-mail parou de receber aquele assunto
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE ... IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum dado muda. Não usa `prisma migrate`.
-- Sem esta tabela o sistema segue como antes: ninguém parou, e o e-mail sai sem o link "Parar de receber".
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-14_avisos_parados.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "avisos_parados" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "grupo" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_parados_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "avisos_parados_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "avisos_parados_empresa_id_email_grupo_key" ON "avisos_parados"("empresa_id", "email", "grupo");

COMMIT;
