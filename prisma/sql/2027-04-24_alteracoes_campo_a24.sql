-- SEGUNDA RODADA, ITEM 5 (A24/A30 no escritório): dados do equipamento alterados em campo e a configuração do app.
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, com padrão:
--     - "app_corrigir_equipamento": "O técnico corrige dados do equipamento" (Equipes > App do colaborador).
--       CONFERENCIA (padrão de fábrica) = grava na hora e o escritório confere; SUGERE = só sugere; NAO = o app não
--       oferece. As empresas que já existem começam em CONFERENCIA: até o app oferecer a correção, nada muda.
--
--   Tabela NOVA (nasce vazia):
--     "equipamento_alteracoes_campo"  um dado do cadastro alterado em campo (campo, valor de antes, valor de depois,
--                                     quem, em qual OS) e a decisão do escritório (Manter, Voltar ao anterior, Aplicar,
--                                     Descartar). Nada é preenchido para o que já existe.
--   Chaves estrangeiras só NA TABELA NOVA, apontando para equipamentos, usuarios e ordens_servico.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE TABLE / CREATE INDEX IF NOT EXISTS e cada
-- chave estrangeira só se ainda não existe NESTA tabela. Nenhum UPDATE, nenhum DELETE, nenhum DROP, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-24_alteracoes_campo_a24.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_corrigir_equipamento" TEXT NOT NULL DEFAULT 'CONFERENCIA';

CREATE TABLE IF NOT EXISTS "equipamento_alteracoes_campo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "equipamento_id" TEXT NOT NULL,
    "campo" TEXT NOT NULL,
    "valor_antes" TEXT,
    "valor_depois" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'CORRECAO',
    "aplicada" BOOLEAN NOT NULL DEFAULT true,
    "situacao" TEXT NOT NULL DEFAULT 'PENDENTE',
    "por_id" TEXT,
    "ordem_servico_id" TEXT,
    "decidido_por_id" TEXT,
    "decidido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipamento_alteracoes_campo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "equipamento_alteracoes_campo_empresa_id_situacao_idx" ON "equipamento_alteracoes_campo"("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "equipamento_alteracoes_campo_equipamento_id_idx" ON "equipamento_alteracoes_campo"("equipamento_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_alteracoes_campo_equipamento_id_fkey' AND conrelid = to_regclass('equipamento_alteracoes_campo')) THEN
    ALTER TABLE "equipamento_alteracoes_campo" ADD CONSTRAINT "equipamento_alteracoes_campo_equipamento_id_fkey" FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_alteracoes_campo_por_id_fkey' AND conrelid = to_regclass('equipamento_alteracoes_campo')) THEN
    ALTER TABLE "equipamento_alteracoes_campo" ADD CONSTRAINT "equipamento_alteracoes_campo_por_id_fkey" FOREIGN KEY ("por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_alteracoes_campo_decidido_por_id_fkey' AND conrelid = to_regclass('equipamento_alteracoes_campo')) THEN
    ALTER TABLE "equipamento_alteracoes_campo" ADD CONSTRAINT "equipamento_alteracoes_campo_decidido_por_id_fkey" FOREIGN KEY ("decidido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_alteracoes_campo_ordem_servico_id_fkey' AND conrelid = to_regclass('equipamento_alteracoes_campo')) THEN
    ALTER TABLE "equipamento_alteracoes_campo" ADD CONSTRAINT "equipamento_alteracoes_campo_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
