-- DRE gerencial: grupos próprios da DRE (lacunas do Conta Azul, 22/12)
-- Aditivo e idempotente: cria a tabela dre_grupos e a coluna categorias_financeiras.dre_grupo_id (vazia).
-- Nenhum dado existente muda: sem grupo da DRE, a categoria segue no grupo do plano, como hoje.
-- Rodar ANTES do merge, no banco de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-01_dre_grupos.sql
BEGIN;

CREATE TABLE IF NOT EXISTS "dre_grupos" (
  "id"         TEXT         NOT NULL,
  "empresa_id" TEXT         NOT NULL,
  "secao"      VARCHAR(30)  NOT NULL,
  "nome"       VARCHAR(80)  NOT NULL,
  "ordem"      INTEGER      NOT NULL DEFAULT 0,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dre_grupos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "dre_grupos_empresa_id_idx" ON "dre_grupos"("empresa_id");

ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "dre_grupo_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dre_grupos_empresa_id_fkey' AND conrelid = '"dre_grupos"'::regclass) THEN
    ALTER TABLE "dre_grupos" ADD CONSTRAINT "dre_grupos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categorias_financeiras_dre_grupo_id_fkey' AND conrelid = '"categorias_financeiras"'::regclass) THEN
    ALTER TABLE "categorias_financeiras" ADD CONSTRAINT "categorias_financeiras_dre_grupo_id_fkey"
      FOREIGN KEY ("dre_grupo_id") REFERENCES "dre_grupos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
