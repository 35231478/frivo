-- MODELOS DE RELATÓRIO DA EMPRESA (31/12/2026): cada empresa cria os modelos dela e escolhe no cliente ou no tipo de OS.
--
--   "relatorio_modelos" (tabela nova): o nome e o que aparece (fotos, checklist, leituras, materiais, assinatura) e se
--                       exige a revisão do responsável técnico
--   "clientes"."relatorio_modelo_id" e "tipos_os"."relatorio_modelo_id": o modelo escolhido. Vazio = o padrão da empresa
--   "relatorios_os" (colunas novas, vazias nos relatórios que já existem)
--      "modelo_aplicado"        a configuração e o modelo com que o relatório foi emitido: depois disso, não mudam
--      "rt_revisado_em", "rt_revisado_por_id", "rt_nome", "rt_registro", "rt_assinatura"
--                               a revisão e a assinatura do responsável técnico
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE, ADD COLUMN, CREATE INDEX e a chave estrangeira
-- que faltar. Nenhum INSERT, UPDATE ou DELETE: nenhum relatório muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-26_relatorio_modelos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "relatorio_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "fotos" BOOLEAN NOT NULL DEFAULT true,
    "checklist" BOOLEAN NOT NULL DEFAULT true,
    "leituras" BOOLEAN NOT NULL DEFAULT true,
    "materiais" BOOLEAN NOT NULL DEFAULT true,
    "assinatura" BOOLEAN NOT NULL DEFAULT true,
    "exige_rt" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "relatorio_modelos_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "relatorio_modelo_id" TEXT;
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "relatorio_modelo_id" TEXT;
ALTER TABLE "relatorios_os"
    ADD COLUMN IF NOT EXISTS "modelo_aplicado" JSONB,
    ADD COLUMN IF NOT EXISTS "rt_revisado_em" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "rt_revisado_por_id" TEXT,
    ADD COLUMN IF NOT EXISTS "rt_nome" TEXT,
    ADD COLUMN IF NOT EXISTS "rt_registro" TEXT,
    ADD COLUMN IF NOT EXISTS "rt_assinatura" TEXT,
    ADD COLUMN IF NOT EXISTS "rt_conteudo" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_modelos_empresa_id_nome_key" ON "relatorio_modelos"("empresa_id", "nome");
CREATE INDEX IF NOT EXISTS "clientes_relatorio_modelo_id_idx" ON "clientes"("relatorio_modelo_id");
CREATE INDEX IF NOT EXISTS "tipos_os_relatorio_modelo_id_idx" ON "tipos_os"("relatorio_modelo_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'relatorio_modelos_empresa_id_fkey' AND conrelid = to_regclass('"relatorio_modelos"')
  ) THEN
    ALTER TABLE "relatorio_modelos" ADD CONSTRAINT "relatorio_modelos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'clientes_relatorio_modelo_id_fkey' AND conrelid = to_regclass('"clientes"')
  ) THEN
    ALTER TABLE "clientes" ADD CONSTRAINT "clientes_relatorio_modelo_id_fkey"
      FOREIGN KEY ("relatorio_modelo_id") REFERENCES "relatorio_modelos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tipos_os_relatorio_modelo_id_fkey' AND conrelid = to_regclass('"tipos_os"')
  ) THEN
    ALTER TABLE "tipos_os" ADD CONSTRAINT "tipos_os_relatorio_modelo_id_fkey"
      FOREIGN KEY ("relatorio_modelo_id") REFERENCES "relatorio_modelos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'relatorios_os_rt_revisado_por_id_fkey' AND conrelid = to_regclass('"relatorios_os"')
  ) THEN
    ALTER TABLE "relatorios_os" ADD CONSTRAINT "relatorios_os_rt_revisado_por_id_fkey"
      FOREIGN KEY ("rt_revisado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
