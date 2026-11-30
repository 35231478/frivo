-- PROJETOS / OBRAS — O-3: o custo por hora da mão de obra congelado na conclusão da atividade.
--
--   "projeto_apontamentos" (tabela nova): por atividade de OS de obra e por pessoa (o responsável e a equipe), as horas e
--   o custo por hora do Custo de pessoal no momento da conclusão. Mudar o salário depois não muda o custo real das horas
--   já feitas. A atividade concluída antes desta tabela fica sem apontamento: usa o custo de hoje até alguém Recalcular.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma tabela nova, três índices e
-- duas chaves estrangeiras com os nomes que o Prisma gera (ON DELETE CASCADE: apagar a obra ou a atividade leva os
-- apontamentos dela). Nada existente é removido nem alterado; nenhuma linha muda; nenhum perfil é tocado. Não cria enum.
-- Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (a tabela "projetos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-21_projetos_o3_apontamentos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "projeto_apontamentos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "tecnico_id" TEXT NOT NULL,
    "horas" DECIMAL(10,4) NOT NULL,
    "custo_hora" DECIMAL(12,4) NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'CONCLUSAO',
    "usuario_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_apontamentos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "projeto_apontamentos_projeto_id_idx" ON "projeto_apontamentos"("projeto_id");
CREATE INDEX IF NOT EXISTS "projeto_apontamentos_empresa_id_idx" ON "projeto_apontamentos"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_apontamentos_atividade_id_tecnico_id_key" ON "projeto_apontamentos"("atividade_id", "tecnico_id");

-- Chaves estrangeiras (só são criadas se ainda não existirem)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_apontamentos_projeto_id_fkey' AND conrelid = to_regclass('"projeto_apontamentos"')) THEN
    ALTER TABLE "projeto_apontamentos" ADD CONSTRAINT "projeto_apontamentos_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_apontamentos_atividade_id_fkey' AND conrelid = to_regclass('"projeto_apontamentos"')) THEN
    ALTER TABLE "projeto_apontamentos" ADD CONSTRAINT "projeto_apontamentos_atividade_id_fkey"
      FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
