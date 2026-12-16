-- OS IGUAL AO FIELD, PARTE 4 (docs/os-field/igual-ao-field.md): A ABA VÍNCULOS.
--
--   "os_vinculos"   uma OS ligada à mão a outra (vale nos dois sentidos: as duas OS mostram o vínculo)
--
-- O contrato, o PMOC, a obra e os orçamentos da OS não passam por esta tabela: já estão na OS e entram na lista da
-- aba sozinhos. As abas Produtos e Serviços não mudam o banco.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as FKs guardadas por
-- conname. Nenhum INSERT, nenhum UPDATE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do SQL da parte 3:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-24_os_vinculos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "os_vinculos" (
  "id"               TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "ordem_servico_id" TEXT         NOT NULL,
  "vinculada_id"     TEXT         NOT NULL,
  "criado_por_id"    TEXT,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_vinculos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "os_vinculos_ordem_servico_id_vinculada_id_key" ON "os_vinculos"("ordem_servico_id", "vinculada_id");
CREATE INDEX IF NOT EXISTS "os_vinculos_vinculada_id_idx" ON "os_vinculos"("vinculada_id");
CREATE INDEX IF NOT EXISTS "os_vinculos_empresa_id_idx" ON "os_vinculos"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_vinculos_empresa_id_fkey') THEN
    ALTER TABLE "os_vinculos" ADD CONSTRAINT "os_vinculos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_vinculos_ordem_servico_id_fkey') THEN
    ALTER TABLE "os_vinculos" ADD CONSTRAINT "os_vinculos_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_vinculos_vinculada_id_fkey') THEN
    ALTER TABLE "os_vinculos" ADD CONSTRAINT "os_vinculos_vinculada_id_fkey"
      FOREIGN KEY ("vinculada_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_vinculos_criado_por_id_fkey') THEN
    ALTER TABLE "os_vinculos" ADD CONSTRAINT "os_vinculos_criado_por_id_fkey"
      FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
