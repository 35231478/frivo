-- HODÔMETRO DO VEÍCULO: a quilometragem que o colaborador informa no checklist diário, com foto opcional.
--
--   "veiculo_hodometros" (tabela nova): uma leitura por checklist preenchido
--      "quilometragem"   o número do painel, em km
--      "foto"            a foto do painel, opcional
--      "lido_em"         a hora em que o colaborador enviou o checklist
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE e CREATE INDEX com IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum dado muda. Não usa `prisma migrate`.
-- Sem este SQL o app continua como está: a quilometragem não aparece no checklist nem no relatório.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-13_veiculo_hodometros.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "veiculo_hodometros" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "veiculo_id" TEXT NOT NULL,
    "tecnico_id" TEXT,
    "checklist_id" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "quilometragem" INTEGER NOT NULL,
    "foto" TEXT,
    "lido_em" TIMESTAMP(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "veiculo_hodometros_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "veiculo_hodometros_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "veiculo_hodometros_veiculo_id_fkey" FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "veiculo_hodometros_tecnico_id_fkey" FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "veiculo_hodometros_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklist_preenchidos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "veiculo_hodometros_checklist_id_key" ON "veiculo_hodometros"("checklist_id");
CREATE INDEX IF NOT EXISTS "veiculo_hodometros_empresa_id_dia_idx" ON "veiculo_hodometros"("empresa_id", "dia");
CREATE INDEX IF NOT EXISTS "veiculo_hodometros_veiculo_id_lido_em_idx" ON "veiculo_hodometros"("veiculo_id", "lido_em");

COMMIT;
