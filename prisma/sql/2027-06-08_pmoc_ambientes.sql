-- PMOC — RELAÇÃO DOS AMBIENTES CLIMATIZADOS (Portaria GM/MS 3.523/1998, anexo I, item 4).
--
-- O que entra (tudo ADITIVO; nada é removido nem alterado):
--   1. "pmoc_ambientes": uma linha por ambiente do plano — nome, setor, área (e se foi estimada),
--      ocupantes fixos e flutuantes, tipo de atividade e carga térmica.
--      O ambiente acha os equipamentos do plano pelo par setor + localização do cadastro; a capacidade
--      instalada é calculada na hora e não é gravada.
--      Setor vazio é '' (não NULL): a chave única (plano, setor, nome) não deixa repetir o ambiente sem setor.
--
-- Não cria enum, por isso é um arquivo só. Apagar o plano apaga os ambientes dele.
--
-- IDEMPOTENTE: IF NOT EXISTS na tabela e nos índices; a chave estrangeira só é criada quando ainda não
-- existe. Pode rodar mais de uma vez. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-08_pmoc_ambientes.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "pmoc_ambientes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "pmoc_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "setor" TEXT NOT NULL DEFAULT '',
    "area_m2" DECIMAL(10,2),
    "area_estimada" BOOLEAN NOT NULL DEFAULT false,
    "ocupantes_fixos" INTEGER,
    "ocupantes_flutuantes" INTEGER,
    "atividade" TEXT,
    "carga_termica_btuh" INTEGER,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pmoc_ambientes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pmoc_ambientes_pmoc_id_setor_nome_key" ON "pmoc_ambientes"("pmoc_id", "setor", "nome");
CREATE INDEX IF NOT EXISTS "pmoc_ambientes_empresa_id_idx" ON "pmoc_ambientes"("empresa_id");

DO $$
DECLARE
  tabela CONSTANT regclass := to_regclass('"pmoc_ambientes"');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_ambientes_pmoc_id_fkey' AND conrelid = tabela) THEN
    ALTER TABLE "pmoc_ambientes" ADD CONSTRAINT "pmoc_ambientes_pmoc_id_fkey"
      FOREIGN KEY ("pmoc_id") REFERENCES "pmocs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
