-- D10 — CHECKLIST POR TIPO DE OS (leva "App pronto pra janeiro 2").
--
--   1. "checklist_modelos" (tabela nova): um modelo extra do checklist de um tipo de equipamento (ex.: "Corretiva
--      (curto)"), que vale só para os tipos de OS escolhidos ("tipos_os_ids"). Sem modelo para o tipo da OS, vale o
--      checklist GERAL de sempre.
--   2. "checklist_tipo_itens"."modelo_id" (coluna nova, NULA): o modelo do item. Nula = o checklist geral — ou seja,
--      todos os itens que já existem continuam no checklist geral, e quem não configurar nada segue exatamente igual.
--   3. "atividade_checklist_modelos" (tabela nova): o modelo de cada tipo de equipamento CONGELADO quando a atividade
--      começa (a OS em andamento não troca de checklist no meio).
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): só tabelas, uma coluna nula,
-- índices e chaves estrangeiras novos, nos nomes que o Prisma gera. Nenhum UPDATE; nada existente é removido nem alterado.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-02-24_checklist_por_tipo_os.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "checklist_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo_equipamento_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipos_os_ids" TEXT[],
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_modelos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "checklist_modelos_tipo_equipamento_id_ativo_idx" ON "checklist_modelos"("tipo_equipamento_id", "ativo");
CREATE INDEX IF NOT EXISTS "checklist_modelos_empresa_id_idx" ON "checklist_modelos"("empresa_id");

ALTER TABLE "checklist_tipo_itens" ADD COLUMN IF NOT EXISTS "modelo_id" TEXT;
CREATE INDEX IF NOT EXISTS "checklist_tipo_itens_modelo_id_idx" ON "checklist_tipo_itens"("modelo_id");

CREATE TABLE IF NOT EXISTS "atividade_checklist_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "tipo_equipamento_id" TEXT NOT NULL,
    "modelo_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "atividade_checklist_modelos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "atividade_checklist_modelos_atividade_id_tipo_equipamento_i_key" ON "atividade_checklist_modelos"("atividade_id", "tipo_equipamento_id");
CREATE INDEX IF NOT EXISTS "atividade_checklist_modelos_empresa_id_idx" ON "atividade_checklist_modelos"("empresa_id");

-- As chaves estrangeiras (só se ainda não existem NESTA tabela: outro schema com o mesmo nome não impede)
DO $$
DECLARE
  fk RECORD;
BEGIN
  FOR fk IN SELECT * FROM (VALUES
    ('checklist_tipo_itens', 'checklist_tipo_itens_modelo_id_fkey',
      'FOREIGN KEY ("modelo_id") REFERENCES "checklist_modelos"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
    ('checklist_modelos', 'checklist_modelos_empresa_id_fkey',
      'FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('checklist_modelos', 'checklist_modelos_tipo_equipamento_id_fkey',
      'FOREIGN KEY ("tipo_equipamento_id") REFERENCES "tipos_equipamento_custom"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('atividade_checklist_modelos', 'atividade_checklist_modelos_empresa_id_fkey',
      'FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('atividade_checklist_modelos', 'atividade_checklist_modelos_atividade_id_fkey',
      'FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('atividade_checklist_modelos', 'atividade_checklist_modelos_tipo_equipamento_id_fkey',
      'FOREIGN KEY ("tipo_equipamento_id") REFERENCES "tipos_equipamento_custom"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('atividade_checklist_modelos', 'atividade_checklist_modelos_modelo_id_fkey',
      'FOREIGN KEY ("modelo_id") REFERENCES "checklist_modelos"("id") ON DELETE RESTRICT ON UPDATE CASCADE')
  ) AS t(tabela, nome, definicao)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = fk.nome AND conrelid = to_regclass(format('%I', fk.tabela))
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', fk.tabela, fk.nome, fk.definicao);
    END IF;
  END LOOP;
END $$;

COMMIT;
