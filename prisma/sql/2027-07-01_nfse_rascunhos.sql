-- EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e. O "Salvar rascunho" da janela "Emitir NFS-e"
-- guarda o que a pessoa ajustou antes de emitir (hoje, a descrição de cada nota), para voltar depois sem perder o texto.
-- Só guarda: nada vai ao PlugNotas nem à prefeitura até o "Emitir".
--
--   tabela "nfse_rascunhos":
--     "empresa_id"        (TEXT, FK empresas)   a empresa dona (multiempresa: toda leitura filtra por ela)
--     "medicao_id"        (TEXT, FK medicoes)   a medição (ou a fatura da OS avulsa) da emissão; um rascunho por medição
--     "discriminacoes"    (JSONB, padrão {})    a descrição de cada nota, pela chave do grupo
--     "atualizado_por_id" (TEXT, nulo)          quem salvou por último (só o id, sem chave estrangeira)
--
-- Tabela nova e vazia: nada muda até alguém salvar um rascunho. Nenhum dado existente é copiado, alterado ou apagado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE/INDEX IF NOT EXISTS e as chaves estrangeiras
-- protegidas. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-01_nfse_rascunhos.sql
--
-- Para desfazer: DROP TABLE "nfse_rascunhos";

BEGIN;

CREATE TABLE IF NOT EXISTS "nfse_rascunhos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "medicao_id" TEXT NOT NULL,
    "discriminacoes" JSONB NOT NULL DEFAULT '{}',
    "atualizado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nfse_rascunhos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "nfse_rascunhos_medicao_id_key" ON "nfse_rascunhos"("medicao_id");

CREATE INDEX IF NOT EXISTS "nfse_rascunhos_empresa_id_idx" ON "nfse_rascunhos"("empresa_id");

DO $$ BEGIN
  ALTER TABLE "nfse_rascunhos" ADD CONSTRAINT "nfse_rascunhos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "nfse_rascunhos" ADD CONSTRAINT "nfse_rascunhos_medicao_id_fkey" FOREIGN KEY ("medicao_id") REFERENCES "medicoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;

-- Conferir:
--   SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'nfse_rascunhos' ORDER BY ordinal_position;
