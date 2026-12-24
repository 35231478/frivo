-- CONFERÊNCIA DA MUDANÇA: os totais do sistema anterior, digitados por quem confere, ao lado dos totais do Frivo.
--
--   "conferencia_mudanca" (tabela nova)
--      uma linha por empresa e item (clientes, equipamentos, receberAberto, receberAberto:2027-02, saldo:<conta>...)
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE ... IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum dado muda. Não usa `prisma migrate`.
-- Sem esta tabela o sistema segue como antes: a tela mostra os totais do Frivo e avisa que ainda não guarda os do outro.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-15_conferencia_mudanca.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conferencia_mudanca" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "valor" DECIMAL(16,2) NOT NULL,
    "informado_por_id" TEXT,
    "informado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conferencia_mudanca_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conferencia_mudanca_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "conferencia_mudanca_informado_por_id_fkey" FOREIGN KEY ("informado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "conferencia_mudanca_empresa_id_item_key" ON "conferencia_mudanca"("empresa_id", "item");

COMMIT;
