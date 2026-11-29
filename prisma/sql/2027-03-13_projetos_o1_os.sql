-- PROJETOS / OBRAS — O-1 (PR B): as OS da obra.
--
--   "projeto_os" (tabela nova): liga a OS à obra e à etapa. Uma linha por OS GERADA pela etapa (com a chave de geração:
--   "D:AAAA-MM-DD" por dia, "S:AAAA-MM-DD" por semana, "U" única) ou por OS avulsa LIGADA à obra (origem VINCULADA, sem
--   chave). "ordem_servico_id" é único: uma OS está em uma obra só. A chave única em "etapa_id" + "chave" é o que impede
--   gerar a mesma OS duas vezes; apagar a OS deixa a linha (sem OS) e a geração não a recria. "quantidade_executada" é o
--   que a OS executou da quantidade prevista da etapa (alimenta o avanço).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA tabela nova, com os índices e as
-- chaves estrangeiras nos nomes que o Prisma gera. Nenhuma coluna é criada em tabela existente — nem em "ordens_servico";
-- nada existente é removido nem alterado; nenhum perfil é tocado. Não cria nem altera enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (PR A), que cria "projetos" e "projeto_etapas".
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-13_projetos_o1_os.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "projeto_os" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "etapa_id" TEXT,
    "ordem_servico_id" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'GERADA',
    "chave" TEXT,
    "data_prevista" TIMESTAMP(3),
    "quantidade_executada" DECIMAL(12,2),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "projeto_os_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_os_ordem_servico_id_key" ON "projeto_os"("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "projeto_os_projeto_id_idx" ON "projeto_os"("projeto_id");
CREATE INDEX IF NOT EXISTS "projeto_os_empresa_id_idx" ON "projeto_os"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_os_etapa_id_chave_key" ON "projeto_os"("etapa_id", "chave");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_os_projeto_id_fkey' AND conrelid = to_regclass('"projeto_os"')) THEN
    ALTER TABLE "projeto_os" ADD CONSTRAINT "projeto_os_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_os_etapa_id_fkey' AND conrelid = to_regclass('"projeto_os"')) THEN
    ALTER TABLE "projeto_os" ADD CONSTRAINT "projeto_os_etapa_id_fkey"
      FOREIGN KEY ("etapa_id") REFERENCES "projeto_etapas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_os_ordem_servico_id_fkey' AND conrelid = to_regclass('"projeto_os"')) THEN
    ALTER TABLE "projeto_os" ADD CONSTRAINT "projeto_os_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
