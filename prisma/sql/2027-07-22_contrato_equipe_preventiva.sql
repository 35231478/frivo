-- EQUIPE DA PREVENTIVA DO CONTRATO (30/12/2026): quem atende as preventivas de cada contrato.
--
--   "contratos" (colunas novas, vazias nos que já existem)
--      "equipe_preventiva_id"   a equipe do contrato
--      "tecnico_preventiva_id"  ou um colaborador só (um dos dois; a tela e as rotas não deixam os dois)
--      "equipe_reserva_id"      a equipe reserva (entra na OS gerada quando a da preventiva não pode)
--      "tecnico_reserva_id"     ou um colaborador reserva só
--   "tipos_os" (coluna nova)
--      "usar_equipe_contrato"   a OS do tipo já vem com a equipe do contrato. Vazia = ligada nos tipos usados em cronograma
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN, CREATE INDEX e a chave estrangeira que faltar.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum contrato recebe equipe sozinho. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-22_contrato_equipe_preventiva.sql

BEGIN;

ALTER TABLE "contratos"
    ADD COLUMN IF NOT EXISTS "equipe_preventiva_id" TEXT,
    ADD COLUMN IF NOT EXISTS "tecnico_preventiva_id" TEXT,
    ADD COLUMN IF NOT EXISTS "equipe_reserva_id" TEXT,
    ADD COLUMN IF NOT EXISTS "tecnico_reserva_id" TEXT;

ALTER TABLE "tipos_os"
    ADD COLUMN IF NOT EXISTS "usar_equipe_contrato" BOOLEAN;

CREATE INDEX IF NOT EXISTS "contratos_equipe_preventiva_id_idx" ON "contratos"("equipe_preventiva_id");
CREATE INDEX IF NOT EXISTS "contratos_tecnico_preventiva_id_idx" ON "contratos"("tecnico_preventiva_id");
CREATE INDEX IF NOT EXISTS "contratos_equipe_reserva_id_idx" ON "contratos"("equipe_reserva_id");
CREATE INDEX IF NOT EXISTS "contratos_tecnico_reserva_id_idx" ON "contratos"("tecnico_reserva_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contratos_equipe_preventiva_id_fkey' AND conrelid = to_regclass('"contratos"')
  ) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_equipe_preventiva_id_fkey"
      FOREIGN KEY ("equipe_preventiva_id") REFERENCES "equipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contratos_tecnico_preventiva_id_fkey' AND conrelid = to_regclass('"contratos"')
  ) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_tecnico_preventiva_id_fkey"
      FOREIGN KEY ("tecnico_preventiva_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contratos_equipe_reserva_id_fkey' AND conrelid = to_regclass('"contratos"')
  ) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_equipe_reserva_id_fkey"
      FOREIGN KEY ("equipe_reserva_id") REFERENCES "equipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contratos_tecnico_reserva_id_fkey' AND conrelid = to_regclass('"contratos"')
  ) THEN
    ALTER TABLE "contratos" ADD CONSTRAINT "contratos_tecnico_reserva_id_fkey"
      FOREIGN KEY ("tecnico_reserva_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
