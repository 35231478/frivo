-- OBRA: o formulário do teste de pressão e vácuo e o do start-up, escolhidos na OS (D-62 e D-63).
--
--   "atividade_formularios" (tabela nova)
--      uma linha por atividade e tipo de equipamento: o formulário que aquele tipo responde naquela atividade
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE ... IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE: nenhum dado muda. Não usa `prisma migrate`.
-- Tabela vazia = tudo como antes: cada OS segue com o formulário vinculado ao tipo de OS.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-15_atividade_formularios.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "atividade_formularios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "tipo_equipamento_id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "finalidade" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "atividade_formularios_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "atividade_formularios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "atividade_formularios_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "atividade_formularios_tipo_equipamento_id_fkey" FOREIGN KEY ("tipo_equipamento_id") REFERENCES "tipos_equipamento_custom"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "atividade_formularios_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "formulario_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "atividade_formularios_atividade_id_tipo_equipamento_id_key" ON "atividade_formularios"("atividade_id", "tipo_equipamento_id");
CREATE INDEX IF NOT EXISTS "atividade_formularios_empresa_id_idx" ON "atividade_formularios"("empresa_id");

COMMIT;
