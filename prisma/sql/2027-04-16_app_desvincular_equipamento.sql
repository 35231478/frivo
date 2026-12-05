-- LEVA "TESTE DE CAMPO 05/12", PR T5: desvincular equipamento da OS (app do técnico e escritório).
--
--   "atividade_equipamentos" (tabela existente) ganha UMA coluna nova, vazia:
--     - "vinculado_em_campo_por_id": o usuário que vinculou o equipamento pelo app (lista da unidade, QR, cadastro em
--       campo). Vazia = previsto na OS (escritório, contrato, PMOC). Os vínculos que já existem ficam vazios: pelo app,
--       nenhum deles sai (só "não atendido"), como hoje.
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, com padrão:
--     - "app_desvincular_equipamento": a permissão do app do colaborador (Equipes > App do colaborador). As empresas que
--       já existem começam LIGADAS (o técnico só desvincula o que ele mesmo vinculou em campo).
--
--   Tabela NOVA (nasce vazia):
--     "os_equipamentos_removidos"  o equipamento desvinculado com "Desvincular e apagar": o que ele tinha na atividade
--                                  (vínculo, respostas, fotos, formulário, materiais) guardado em "dados", para o
--                                  escritório recuperar até a OS ser concluída. Fora das tabelas da execução, nunca entra
--                                  no relatório.
--   Chaves estrangeiras só NA TABELA NOVA, apontando para empresas, ordens_servico, atividades_os e equipamentos.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE TABLE / CREATE INDEX IF NOT EXISTS e cada
-- chave estrangeira só se ainda não existe NESTA tabela. Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhum dado.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-16_app_desvincular_equipamento.sql

BEGIN;

ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "vinculado_em_campo_por_id" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_desvincular_equipamento" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "os_equipamentos_removidos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "equipamento_id" TEXT NOT NULL,
    "fotos" INTEGER NOT NULL DEFAULT 0,
    "respostas" INTEGER NOT NULL DEFAULT 0,
    "materiais" INTEGER NOT NULL DEFAULT 0,
    "dados" JSONB NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'app',
    "removido_por_id" TEXT NOT NULL,
    "removido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recuperado_por_id" TEXT,
    "recuperado_em" TIMESTAMP(3),

    CONSTRAINT "os_equipamentos_removidos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "os_equipamentos_removidos_empresa_id_ordem_servico_id_idx" ON "os_equipamentos_removidos"("empresa_id", "ordem_servico_id");
CREATE INDEX IF NOT EXISTS "os_equipamentos_removidos_atividade_id_idx" ON "os_equipamentos_removidos"("atividade_id");
CREATE INDEX IF NOT EXISTS "os_equipamentos_removidos_equipamento_id_idx" ON "os_equipamentos_removidos"("equipamento_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_equipamentos_removidos_empresa_id_fkey' AND conrelid = to_regclass('os_equipamentos_removidos')) THEN
    ALTER TABLE "os_equipamentos_removidos" ADD CONSTRAINT "os_equipamentos_removidos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_equipamentos_removidos_ordem_servico_id_fkey' AND conrelid = to_regclass('os_equipamentos_removidos')) THEN
    ALTER TABLE "os_equipamentos_removidos" ADD CONSTRAINT "os_equipamentos_removidos_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_equipamentos_removidos_atividade_id_fkey' AND conrelid = to_regclass('os_equipamentos_removidos')) THEN
    ALTER TABLE "os_equipamentos_removidos" ADD CONSTRAINT "os_equipamentos_removidos_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_equipamentos_removidos_equipamento_id_fkey' AND conrelid = to_regclass('os_equipamentos_removidos')) THEN
    ALTER TABLE "os_equipamentos_removidos" ADD CONSTRAINT "os_equipamentos_removidos_equipamento_id_fkey" FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
