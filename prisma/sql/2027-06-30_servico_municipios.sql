-- IMPOSTOS POR CIDADE DE PRESTAÇÃO NO SERVIÇO (Frente F, item 7): a regra de ISS de UM serviço numa cidade, dentro do
-- cadastro do serviço. Hoje a tabela "ISS por município" (iss_municipios, nos Dados fiscais) vale para todos os serviços
-- da cidade; esta tabela deixa um serviço ter alíquota, ISS retido, "ISS devido no local" e código municipal próprios
-- numa cidade.
--
--   tabela "servico_municipios":
--     "empresa_id"          (TEXT, FK empresas)      a empresa dona (multiempresa: toda leitura filtra por ela)
--     "servico_id"          (TEXT, FK servicos)      o serviço
--     "uf", "cidade", "chave", "codigo_ibge"         a cidade, da lista nacional (mesma chave de iss_municipios)
--     "aliquota_iss"        (DECIMAL(5,2), nulo)     vazio = a da cidade em ISS por município, senão a do serviço
--     "iss_retido"          (BOOLEAN, padrão false)
--     "iss_devido_no_local" (BOOLEAN, padrão false)  exceção da LC 116, art. 3º, só para este serviço nesta cidade
--     "codigo_municipal"    (TEXT, nulo)             código de tributação da cidade; vazio = o do serviço
--     "observacao"          (TEXT, nulo)
--   única por (servico_id, chave): a mesma cidade não entra duas vezes no serviço.
--
-- Tabela nova e vazia: nada muda até alguém incluir uma cidade num serviço. Nenhum dado existente é copiado, alterado ou
-- apagado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE/INDEX IF NOT EXISTS e as chaves estrangeiras
-- protegidas. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_servico_municipios.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "servico_municipios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "servico_id" TEXT NOT NULL,
    "uf" TEXT NOT NULL,
    "cidade" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "codigo_ibge" TEXT,
    "aliquota_iss" DECIMAL(5,2),
    "iss_retido" BOOLEAN NOT NULL DEFAULT false,
    "iss_devido_no_local" BOOLEAN NOT NULL DEFAULT false,
    "codigo_municipal" TEXT,
    "observacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servico_municipios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "servico_municipios_servico_id_chave_key" ON "servico_municipios"("servico_id", "chave");

CREATE INDEX IF NOT EXISTS "servico_municipios_empresa_id_idx" ON "servico_municipios"("empresa_id");

DO $$ BEGIN
  ALTER TABLE "servico_municipios" ADD CONSTRAINT "servico_municipios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "servico_municipios" ADD CONSTRAINT "servico_municipios_servico_id_fkey" FOREIGN KEY ("servico_id") REFERENCES "servicos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
