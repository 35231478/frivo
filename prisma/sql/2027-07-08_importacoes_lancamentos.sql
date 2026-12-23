-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- IMPORTAÇÕES como no Conta Azul (auditoria de 23/12, linhas 252 a 259)
--
--  1. documentos_importados: o lançamento pode ser RECEITA (e aí aponta para a conta a receber), um arquivo pode ter
--     vários lançamentos (as outras linhas apontam para a primeira) e o arquivo pode ser anexado a uma conta que já
--     existia. gravado_por_regra guarda o nome da automação que criou a conta sozinha.
--  2. conciliacao_automacoes: escopo diz onde a regra vale. EXTRATO é a conciliação bancária (todas as de hoje);
--     DOCUMENTO são as regras próprias de Importações.
--
-- Aditivo e idempotente: só colunas novas, com valor padrão, e índices. Nenhum UPDATE e nenhum DELETE. Tudo o que já
-- existe continua como está: despesa, um lançamento por arquivo e regra da conciliação. Rodar de novo não muda nada.
-- Depende de: 2027-06-30_importacoes_fila.sql e 2027-07-06_conciliacao_automatica.sql.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-08_importacoes_lancamentos.sql
--
-- Para desfazer: ALTER TABLE "documentos_importados" DROP COLUMN "tipo_lancamento", DROP COLUMN "conta_receber_id",
--   DROP COLUMN "documento_origem_id", DROP COLUMN "parte", DROP COLUMN "anexado", DROP COLUMN "gravado_por_regra";
--   ALTER TABLE "conciliacao_automacoes" DROP COLUMN "escopo";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "tipo_lancamento" TEXT NOT NULL DEFAULT 'DESPESA';
ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "conta_receber_id" TEXT;
-- As outras linhas do mesmo arquivo apontam para a primeira, que guarda o arquivo
ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "documento_origem_id" TEXT;
ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "parte" INTEGER NOT NULL DEFAULT 1;
-- O arquivo foi para uma conta que já existia (Buscar lançamento), em vez de criar outra
ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "anexado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "documentos_importados" ADD COLUMN IF NOT EXISTS "gravado_por_regra" TEXT;

ALTER TABLE "conciliacao_automacoes" ADD COLUMN IF NOT EXISTS "escopo" TEXT NOT NULL DEFAULT 'EXTRATO';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documentos_importados_tipo_lancamento_check' AND conrelid = '"documentos_importados"'::regclass) THEN
    ALTER TABLE "documentos_importados" ADD CONSTRAINT "documentos_importados_tipo_lancamento_check" CHECK ("tipo_lancamento" IN ('DESPESA', 'RECEITA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documentos_importados_conta_receber_id_fkey' AND conrelid = '"documentos_importados"'::regclass) THEN
    ALTER TABLE "documentos_importados" ADD CONSTRAINT "documentos_importados_conta_receber_id_fkey"
      FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documentos_importados_documento_origem_id_fkey' AND conrelid = '"documentos_importados"'::regclass) THEN
    ALTER TABLE "documentos_importados" ADD CONSTRAINT "documentos_importados_documento_origem_id_fkey"
      FOREIGN KEY ("documento_origem_id") REFERENCES "documentos_importados"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conciliacao_automacoes_escopo_check' AND conrelid = '"conciliacao_automacoes"'::regclass) THEN
    ALTER TABLE "conciliacao_automacoes" ADD CONSTRAINT "conciliacao_automacoes_escopo_check" CHECK ("escopo" IN ('EXTRATO', 'DOCUMENTO'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "documentos_importados_conta_receber_id_idx" ON "documentos_importados" ("conta_receber_id");
CREATE INDEX IF NOT EXISTS "documentos_importados_documento_origem_id_idx" ON "documentos_importados" ("documento_origem_id");

COMMIT;
