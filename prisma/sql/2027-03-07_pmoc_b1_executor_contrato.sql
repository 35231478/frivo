-- ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- PMOC B-1 — quem executa as OS do cronograma e o contrato ligado ao plano.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Passo a passo: docs/pmoc-b1.md.
--
--  - pmocs.tecnico_padrao_id / equipe_padrao_id (TEXT, opcionais): o técnico OU a equipe que recebe as OS geradas
--    pelo cronograma. NULOS = como sempre (a OS nasce sem técnico).
--  - pmocs.contrato_id (TEXT, opcional): o contrato do cliente a que o plano está ligado; a ficha do contrato mostra o plano.
--  - pmoc_cronogramas.tecnico_id / equipe_id (TEXT, opcionais): quem executa as OS daquele item, no lugar do padrão
--    do plano. NULOS = vale o do plano.
--  As chaves estrangeiras ficam ON DELETE SET NULL: apagar um técnico, uma equipe ou um contrato só esvazia o campo.
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhum perfil de acesso nem configuração é alterado.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE "pmocs" ADD COLUMN IF NOT EXISTS "tecnico_padrao_id" TEXT;
ALTER TABLE "pmocs" ADD COLUMN IF NOT EXISTS "equipe_padrao_id" TEXT;
ALTER TABLE "pmocs" ADD COLUMN IF NOT EXISTS "contrato_id" TEXT;
ALTER TABLE "pmoc_cronogramas" ADD COLUMN IF NOT EXISTS "tecnico_id" TEXT;
ALTER TABLE "pmoc_cronogramas" ADD COLUMN IF NOT EXISTS "equipe_id" TEXT;

CREATE INDEX IF NOT EXISTS "pmocs_contrato_id_idx" ON "pmocs" ("contrato_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmocs_tecnico_padrao_id_fkey' AND conrelid = '"pmocs"'::regclass) THEN
    ALTER TABLE "pmocs" ADD CONSTRAINT "pmocs_tecnico_padrao_id_fkey"
      FOREIGN KEY ("tecnico_padrao_id") REFERENCES "tecnicos" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmocs_equipe_padrao_id_fkey' AND conrelid = '"pmocs"'::regclass) THEN
    ALTER TABLE "pmocs" ADD CONSTRAINT "pmocs_equipe_padrao_id_fkey"
      FOREIGN KEY ("equipe_padrao_id") REFERENCES "equipes" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmocs_contrato_id_fkey' AND conrelid = '"pmocs"'::regclass) THEN
    ALTER TABLE "pmocs" ADD CONSTRAINT "pmocs_contrato_id_fkey"
      FOREIGN KEY ("contrato_id") REFERENCES "contratos" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_cronogramas_tecnico_id_fkey' AND conrelid = '"pmoc_cronogramas"'::regclass) THEN
    ALTER TABLE "pmoc_cronogramas" ADD CONSTRAINT "pmoc_cronogramas_tecnico_id_fkey"
      FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_cronogramas_equipe_id_fkey' AND conrelid = '"pmoc_cronogramas"'::regclass) THEN
    ALTER TABLE "pmoc_cronogramas" ADD CONSTRAINT "pmoc_cronogramas_equipe_id_fkey"
      FOREIGN KEY ("equipe_id") REFERENCES "equipes" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
