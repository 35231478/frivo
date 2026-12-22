-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NF-e DE PRODUTO, PR2 (21/12) — série e numeração próprias da NF-e
--
-- nfe_series: a série da NF-e e o próximo número dela, por empresa, por ambiente e por série. O número de teste
--   (HOMOLOGACAO) nunca gasta o de produção. Nesta fase o sistema só aceita HOMOLOGACAO. Cada empresa recebe a
--   série 1 na primeira vez que abre a tela (o sistema cria; este arquivo não insere nada).
--
-- A permissão "Emitir NF-e" não precisa de SQL: mora no JSON do perfil. Perfil gravado antes não a tem (nenhum
-- UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre.
--
-- Aditivo e idempotente: uma tabela nova, um índice único e uma chave. Nenhuma tabela que já existe muda. Rodar de
-- novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-25_nfe_series.sql
--
-- Para desfazer:
--   DROP TABLE "nfe_series";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "nfe_series" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ambiente" TEXT NOT NULL DEFAULT 'HOMOLOGACAO',
    "nome" TEXT NOT NULL,
    "serie" INTEGER NOT NULL,
    "proximo_numero" INTEGER NOT NULL DEFAULT 1,
    "padrao" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "nfe_series_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "nfe_series_empresa_id_ambiente_serie_key" ON "nfe_series" ("empresa_id", "ambiente", "serie");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'nfe_series_empresa_id_fkey') THEN
    ALTER TABLE "nfe_series" ADD CONSTRAINT "nfe_series_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir:
-- SELECT count(*) FROM information_schema.columns WHERE table_name = 'nfe_series';  (10)
