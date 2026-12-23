-- D-25 e D-28 (PMOC, fiscalização). Só aditivo e idempotente.
--  D-25: os valores medidos do laudo da qualidade do ar (RE ANVISA 9/2003), opcionais, num JSON.
--  D-28: a aprovação do registro do mês pelo responsável técnico do plano, no sistema (opcional).
BEGIN;

ALTER TABLE "laudos_qualidade_ar" ADD COLUMN IF NOT EXISTS "parametros" JSONB;

CREATE TABLE IF NOT EXISTS "pmoc_aprovacoes_mes" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "pmoc_id" TEXT NOT NULL,
  "mes" TEXT NOT NULL,
  "rt_tecnico_id" TEXT,
  "rt_nome" TEXT NOT NULL,
  "rt_registro" TEXT,
  "aprovado_por_id" TEXT,
  "aprovado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "desfeito_em" TIMESTAMP(3),
  CONSTRAINT "pmoc_aprovacoes_mes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pmoc_aprovacoes_mes_pmoc_id_mes_key" ON "pmoc_aprovacoes_mes"("pmoc_id", "mes");
CREATE INDEX IF NOT EXISTS "pmoc_aprovacoes_mes_empresa_id_idx" ON "pmoc_aprovacoes_mes"("empresa_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_aprovacoes_mes_pmoc_id_fkey') THEN
    ALTER TABLE "pmoc_aprovacoes_mes" ADD CONSTRAINT "pmoc_aprovacoes_mes_pmoc_id_fkey"
      FOREIGN KEY ("pmoc_id") REFERENCES "pmocs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
