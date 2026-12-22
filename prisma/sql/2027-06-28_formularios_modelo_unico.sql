-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FORMULÁRIOS: MODELO ÚNICO (22/12), passo 1. Decisão do Edione: um jeito só de fazer formulário, no
-- padrão do Field Control, usado pelo app do técnico, pela OS, pelo PMOC, pelo relatório e pelo checklist
-- de veículo. Este SQL só CRIA a estrutura nova; nada lê nem grava nela ainda.
--
-- Entram:
--   enum "TipoCampo": 10 valores novos (os tipos do Field que faltavam e os do checklist de equipamento)
--   enums "VisibilidadeFormulario", "OperadorCondicaoFormulario", "AlvoVinculoFormulario"
--   "formulario_templates": visibilidade (padrão PUBLICO), avaliado (padrão false), arquivado_em,
--                           atualizado_em, origem_legado
--   "formulario_campos":    descricao, config, origem_legado
--   tabelas "formulario_condicoes", "formulario_vinculos", "formulario_historico",
--           "formulario_preenchimentos", "formulario_respostas"
--
-- Os formulários que já existem ficam como estão (Público, não avaliado). Nenhum dado é copiado nem
-- alterado: a cópia dos checklists e respostas atuais vem num SQL separado, para aprovação antes.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT
-- EXISTS, ADD VALUE IF NOT EXISTS e as chaves estrangeiras protegidas. Nenhum INSERT, UPDATE ou DELETE.
--
-- Não usa `prisma migrate`. Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-28_formularios_modelo_unico.sql
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

DO $$ BEGIN
  CREATE TYPE "VisibilidadeFormulario" AS ENUM ('PUBLICO', 'INTERNO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "OperadorCondicaoFormulario" AS ENUM ('IGUAL', 'DIFERENTE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AlvoVinculoFormulario" AS ENUM ('TIPO_OS', 'TIPO_EQUIPAMENTO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'SELECAO_UNICA';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'LISTA';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'HORA';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'MULTIPLAS_IMAGENS';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'TELEFONE';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'MOEDA';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'EMAIL';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'DOCUMENTO';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'OK_ATENCAO_NA';

ALTER TYPE "TipoCampo" ADD VALUE IF NOT EXISTS 'MEDICAO';

ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "arquivado_em" TIMESTAMP(3);

ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "avaliado" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "origem_legado" TEXT;

ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "visibilidade" "VisibilidadeFormulario" NOT NULL DEFAULT 'PUBLICO';

ALTER TABLE "formulario_campos" ADD COLUMN IF NOT EXISTS "config" JSONB;

ALTER TABLE "formulario_campos" ADD COLUMN IF NOT EXISTS "descricao" TEXT;

ALTER TABLE "formulario_campos" ADD COLUMN IF NOT EXISTS "origem_legado" TEXT;

CREATE TABLE IF NOT EXISTS "formulario_condicoes" (
    "id" TEXT NOT NULL,
    "campo_id" TEXT NOT NULL,
    "campo_origem_id" TEXT NOT NULL,
    "operador" "OperadorCondicaoFormulario" NOT NULL DEFAULT 'IGUAL',
    "valor" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "formulario_condicoes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "formulario_vinculos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "alvo" "AlvoVinculoFormulario" NOT NULL,
    "tipo_os_id" TEXT,
    "tipo_equipamento_id" TEXT,
    "obrigatorio_concluir" BOOLEAN NOT NULL DEFAULT false,
    "obrigatorio_impedir" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "formulario_vinculos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "formulario_historico" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "acao" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "antes" JSONB,
    "depois" JSONB,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "formulario_historico_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "formulario_preenchimentos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "atividade_id" TEXT,
    "equipamento_id" TEXT,
    "veiculo_id" TEXT,
    "preenchido_por_id" TEXT,
    "pontuacao" DECIMAL(10,2),
    "concluido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem_legado" TEXT,

    CONSTRAINT "formulario_preenchimentos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "formulario_respostas" (
    "id" TEXT NOT NULL,
    "preenchimento_id" TEXT NOT NULL,
    "campo_id" TEXT NOT NULL,
    "valor" TEXT,
    "valor_numero" DECIMAL(14,4),
    "arquivos" JSONB,
    "observacao" TEXT,
    "fora_da_faixa" BOOLEAN NOT NULL DEFAULT false,
    "texto_pergunta" TEXT,
    "respondido_por_id" TEXT,
    "respondido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem_legado" TEXT,

    CONSTRAINT "formulario_respostas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "formulario_condicoes_campo_id_idx" ON "formulario_condicoes"("campo_id");

CREATE INDEX IF NOT EXISTS "formulario_vinculos_empresa_id_alvo_idx" ON "formulario_vinculos"("empresa_id", "alvo");

CREATE INDEX IF NOT EXISTS "formulario_vinculos_formulario_id_idx" ON "formulario_vinculos"("formulario_id");

CREATE INDEX IF NOT EXISTS "formulario_historico_formulario_id_criado_em_idx" ON "formulario_historico"("formulario_id", "criado_em");

CREATE INDEX IF NOT EXISTS "formulario_preenchimentos_empresa_id_atividade_id_idx" ON "formulario_preenchimentos"("empresa_id", "atividade_id");

CREATE INDEX IF NOT EXISTS "formulario_preenchimentos_formulario_id_idx" ON "formulario_preenchimentos"("formulario_id");

CREATE INDEX IF NOT EXISTS "formulario_preenchimentos_veiculo_id_idx" ON "formulario_preenchimentos"("veiculo_id");

CREATE UNIQUE INDEX IF NOT EXISTS "formulario_preenchimentos_empresa_id_origem_legado_key" ON "formulario_preenchimentos"("empresa_id", "origem_legado");

CREATE INDEX IF NOT EXISTS "formulario_respostas_campo_id_idx" ON "formulario_respostas"("campo_id");

CREATE UNIQUE INDEX IF NOT EXISTS "formulario_respostas_preenchimento_id_campo_id_key" ON "formulario_respostas"("preenchimento_id", "campo_id");

CREATE UNIQUE INDEX IF NOT EXISTS "formulario_templates_empresa_id_origem_legado_key" ON "formulario_templates"("empresa_id", "origem_legado");

CREATE UNIQUE INDEX IF NOT EXISTS "formulario_campos_formulario_id_origem_legado_key" ON "formulario_campos"("formulario_id", "origem_legado");

DO $$ BEGIN
  ALTER TABLE "formulario_condicoes" ADD CONSTRAINT "formulario_condicoes_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "formulario_campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_condicoes" ADD CONSTRAINT "formulario_condicoes_campo_origem_id_fkey" FOREIGN KEY ("campo_origem_id") REFERENCES "formulario_campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_vinculos" ADD CONSTRAINT "formulario_vinculos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_vinculos" ADD CONSTRAINT "formulario_vinculos_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "formulario_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_vinculos" ADD CONSTRAINT "formulario_vinculos_tipo_os_id_fkey" FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_vinculos" ADD CONSTRAINT "formulario_vinculos_tipo_equipamento_id_fkey" FOREIGN KEY ("tipo_equipamento_id") REFERENCES "tipos_equipamento_custom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_historico" ADD CONSTRAINT "formulario_historico_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_historico" ADD CONSTRAINT "formulario_historico_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "formulario_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_historico" ADD CONSTRAINT "formulario_historico_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "formulario_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_equipamento_id_fkey" FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_veiculo_id_fkey" FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_preenchimentos" ADD CONSTRAINT "formulario_preenchimentos_preenchido_por_id_fkey" FOREIGN KEY ("preenchido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_respostas" ADD CONSTRAINT "formulario_respostas_preenchimento_id_fkey" FOREIGN KEY ("preenchimento_id") REFERENCES "formulario_preenchimentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_respostas" ADD CONSTRAINT "formulario_respostas_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "formulario_campos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "formulario_respostas" ADD CONSTRAINT "formulario_respostas_respondido_por_id_fkey" FOREIGN KEY ("respondido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;

-- Conferir:
-- SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'formulario\_%' ORDER BY 1;
-- SELECT enum_range(NULL::"TipoCampo");
