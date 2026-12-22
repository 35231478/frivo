-- LACUNAS DO CONTA AZUL (22/12): o relatório personalizado salvo (Relatórios › aba Personalizados). Entra uma tabela:
--
--   "relatorios_personalizados"   um relatório do catálogo (relatorio_id) com o nome dado pela pessoa e o endereço da
--                                 tela com os filtros escolhidos (url). periodo_atual = o período foi tirado do endereço
--                                 e o relatório abre sempre no período padrão da tela. Da empresa (empresa_id); quem
--                                 criou fica em criado_por_id (vazio se a pessoa for apagada).
--
-- Nenhuma tabela que já existe muda. Nenhum dado é copiado nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS e as duas chaves
-- estrangeiras criadas só se ainda não existirem. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_relatorios_personalizados.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "relatorios_personalizados" (
  "id"            TEXT NOT NULL,
  "empresa_id"    TEXT NOT NULL,
  "criado_por_id" TEXT,
  "nome"          VARCHAR(80) NOT NULL,
  "relatorio_id"  VARCHAR(60) NOT NULL,
  "url"           TEXT NOT NULL,
  "periodo_atual" BOOLEAN NOT NULL DEFAULT true,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "relatorios_personalizados_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "relatorios_personalizados_empresa_id_idx" ON "relatorios_personalizados"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorios_personalizados_empresa_id_fkey' AND conrelid = '"relatorios_personalizados"'::regclass) THEN
    ALTER TABLE "relatorios_personalizados" ADD CONSTRAINT "relatorios_personalizados_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorios_personalizados_criado_por_id_fkey' AND conrelid = '"relatorios_personalizados"'::regclass) THEN
    ALTER TABLE "relatorios_personalizados" ADD CONSTRAINT "relatorios_personalizados_criado_por_id_fkey"
      FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
