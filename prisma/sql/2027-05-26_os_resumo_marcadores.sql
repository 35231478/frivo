-- OS IGUAL AO FIELD, PARTE 7 (docs/os-field/igual-ao-field.md e a parte 8 da proposta.md): RESUMO DA OS COM IA,
-- MARCADORES, CLASSIFICAÇÃO, TIPO DE OS NA OS E "VISUALIZADO EM".
--
--   "ordens_servico"."resumo"            o Resumo da OS (texto da IA ou escrito à mão)
--   "ordens_servico"."resumo_em"         quando foi feito ou editado
--   "ordens_servico"."resumo_por_id"     quem editou à mão ou pediu o "Refazer" (vazio = feito ao abrir a OS)
--   "ordens_servico"."resumo_editado"    true = escrito à mão: a IA não troca sozinho
--   "ordens_servico"."resumo_base"       a marca do que a IA leu; a OS mudou, a marca muda e o resumo é refeito
--   "ordens_servico"."tipo_os_id"        o Tipo de OS da própria OS (vazio nas OS de antes)
--   "os_marcadores"                      os marcadores de cada empresa (nome e cor)
--   "os_marcador_vinculos"               qual marcador está em qual OS
--   "classificacoes_atividade"           a lista de classificações de cada empresa
--   "atividades_os"."classificacao_id"   a classificação da atividade
--   "atividades_os"."visualizada_em"     a primeira vez que o colaborador abriu a atividade no app
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e
-- as FKs guardadas por conname. Nenhum INSERT, nenhum UPDATE: as colunas nascem vazias e nenhuma OS muda (as OS de
-- antes continuam mostrando o tipo das atividades). Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do SQL da parte 5:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-26_os_resumo_marcadores.sql

BEGIN;

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "resumo" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "resumo_em" TIMESTAMP(3);
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "resumo_por_id" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "resumo_editado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "resumo_base" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "tipo_os_id" TEXT;

CREATE TABLE IF NOT EXISTS "os_marcadores" (
  "id"         TEXT         NOT NULL,
  "empresa_id" TEXT         NOT NULL,
  "nome"       TEXT         NOT NULL,
  "cor"        TEXT         NOT NULL,
  "ativo"      BOOLEAN      NOT NULL DEFAULT true,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_marcadores_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "os_marcadores_empresa_id_nome_key" ON "os_marcadores"("empresa_id", "nome");

CREATE TABLE IF NOT EXISTS "os_marcador_vinculos" (
  "ordem_servico_id" TEXT         NOT NULL,
  "marcador_id"      TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_marcador_vinculos_pkey" PRIMARY KEY ("ordem_servico_id", "marcador_id")
);
CREATE INDEX IF NOT EXISTS "os_marcador_vinculos_marcador_id_idx" ON "os_marcador_vinculos"("marcador_id");
CREATE INDEX IF NOT EXISTS "os_marcador_vinculos_empresa_id_idx" ON "os_marcador_vinculos"("empresa_id");

CREATE TABLE IF NOT EXISTS "classificacoes_atividade" (
  "id"         TEXT         NOT NULL,
  "empresa_id" TEXT         NOT NULL,
  "nome"       TEXT         NOT NULL,
  "ativo"      BOOLEAN      NOT NULL DEFAULT true,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "classificacoes_atividade_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "classificacoes_atividade_empresa_id_nome_key" ON "classificacoes_atividade"("empresa_id", "nome");

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "classificacao_id" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "visualizada_em" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ordens_servico_resumo_por_id_fkey') THEN
    ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_resumo_por_id_fkey"
      FOREIGN KEY ("resumo_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ordens_servico_tipo_os_id_fkey') THEN
    ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tipo_os_id_fkey"
      FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_marcadores_empresa_id_fkey') THEN
    ALTER TABLE "os_marcadores" ADD CONSTRAINT "os_marcadores_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_marcador_vinculos_ordem_servico_id_fkey') THEN
    ALTER TABLE "os_marcador_vinculos" ADD CONSTRAINT "os_marcador_vinculos_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_marcador_vinculos_marcador_id_fkey') THEN
    ALTER TABLE "os_marcador_vinculos" ADD CONSTRAINT "os_marcador_vinculos_marcador_id_fkey"
      FOREIGN KEY ("marcador_id") REFERENCES "os_marcadores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_marcador_vinculos_empresa_id_fkey') THEN
    ALTER TABLE "os_marcador_vinculos" ADD CONSTRAINT "os_marcador_vinculos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'classificacoes_atividade_empresa_id_fkey') THEN
    ALTER TABLE "classificacoes_atividade" ADD CONSTRAINT "classificacoes_atividade_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividades_os_classificacao_id_fkey') THEN
    ALTER TABLE "atividades_os" ADD CONSTRAINT "atividades_os_classificacao_id_fkey"
      FOREIGN KEY ("classificacao_id") REFERENCES "classificacoes_atividade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
