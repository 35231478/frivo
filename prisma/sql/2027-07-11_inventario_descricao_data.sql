-- INVENTÁRIO (padrão Conta Azul, linhas 603 a 619): descrição, data do inventário e a aprovação por outra pessoa.
--
--   "contagens_estoque" (colunas novas)
--      "descricao"                      o nome do inventário; vazio nos que já existem
--      "data_inventario"                o dia do inventário; vazio nos que já existem (vale o dia em que foi criado)
--   "configuracoes" (coluna nova)
--      "aprovar_inventario"             concluir espera a aprovação de outra pessoa; desligado por padrão
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum saldo muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-11_inventario_descricao_data.sql

BEGIN;

ALTER TABLE "contagens_estoque"
    ADD COLUMN IF NOT EXISTS "descricao" TEXT,
    ADD COLUMN IF NOT EXISTS "data_inventario" DATE;

ALTER TABLE "configuracoes"
    ADD COLUMN IF NOT EXISTS "aprovar_inventario" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
