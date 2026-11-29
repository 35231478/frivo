-- PROJETOS / OBRAS — O-1 (PR A): o cadastro da obra, as etapas, os documentos, a trilha e os modelos de etapas.
--
--   1. "projetos": a obra — cliente, local (unidade), título, responsável, período previsto e real, valor fechado e
--      forma de recebimento (a O-1 só guarda), situação (TEXTO: EM_ORCAMENTO, APROVADO, EM_EXECUCAO, PAUSADO, ENTREGUE,
--      ENCERRADO, CANCELADO) com o motivo e a data da última mudança, sábado e domingo nas OS da obra, o ajuste manual
--      do avanço e o orçamento de origem (espaço para a fase de custos). Número OBR-N pela numeração da empresa.
--   2. "projeto_etapas": a estrutura da obra — ordem, peso no avanço, datas previstas, técnico ou equipe, tipo de OS,
--      quantidade prevista e a unidade dela, a frequência das OS (DIARIA, SEMANAL, UNICA) e o ajuste manual do avanço.
--   3. "projeto_documentos": contrato, projeto, ART, aditivo e outros — o arquivo fora do banco (lib/arquivos), com
--      quem enviou; substituir guarda o anterior ("substituido_por_id").
--   4. "projeto_historico": a trilha da obra (quem, o quê, quando), com o nome de quem fez gravado.
--   5. "projeto_modelos" e "projeto_modelo_etapas": os modelos de etapas da empresa.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): SEIS tabelas novas, com os
-- índices e as chaves estrangeiras nos nomes que o Prisma gera. Nenhuma coluna é criada em tabela existente; nada
-- existente é removido nem alterado; nenhum perfil de acesso é tocado (o dono liga "Projetos" nos perfis). Não cria
-- nem altera enum (situação e tipos são texto): por isso é um arquivo só. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-12_projetos_o1.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "projetos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "cliente_id" TEXT NOT NULL,
    "unidade_id" TEXT,
    "responsavel_id" TEXT,
    "data_inicio" DATE,
    "data_fim" DATE,
    "data_inicio_real" DATE,
    "data_entrega" DATE,
    "valor_fechado" DECIMAL(14,2),
    "forma_recebimento" TEXT,
    "recebimento_obs" TEXT,
    "situacao" TEXT NOT NULL DEFAULT 'EM_ORCAMENTO',
    "situacao_motivo" TEXT,
    "situacao_em" TIMESTAMP(3),
    "inclui_sabado" BOOLEAN NOT NULL DEFAULT false,
    "inclui_domingo" BOOLEAN NOT NULL DEFAULT false,
    "avanco_manual" DECIMAL(5,2),
    "avanco_manual_motivo" TEXT,
    "orcamento_id" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projetos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_etapas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "peso" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "data_inicio" DATE,
    "data_fim" DATE,
    "tecnico_id" TEXT,
    "equipe_id" TEXT,
    "tipo_os_id" TEXT,
    "quantidade_prevista" DECIMAL(12,2),
    "unidade_quantidade" TEXT,
    "frequencia_os" TEXT NOT NULL DEFAULT 'UNICA',
    "avanco_manual" DECIMAL(5,2),
    "avanco_manual_motivo" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_etapas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_documentos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT,
    "arquivo_nome" TEXT NOT NULL,
    "arquivo_tipo" TEXT NOT NULL,
    "arquivo_tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "enviado_por_id" TEXT,
    "enviado_por_nome" TEXT NOT NULL,
    "substituido_por_id" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_documentos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_historico" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "usuario_nome" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "detalhes" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projeto_historico_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_modelos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "projeto_modelo_etapas" (
    "id" TEXT NOT NULL,
    "modelo_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "peso" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "inicio_dia" INTEGER,
    "duracao_dias" INTEGER,
    "tipo_os_id" TEXT,
    "quantidade_prevista" DECIMAL(12,2),
    "unidade_quantidade" TEXT,
    "frequencia_os" TEXT NOT NULL DEFAULT 'UNICA',

    CONSTRAINT "projeto_modelo_etapas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "projetos_empresa_id_ativo_situacao_idx" ON "projetos"("empresa_id", "ativo", "situacao");

CREATE INDEX IF NOT EXISTS "projetos_empresa_id_data_fim_idx" ON "projetos"("empresa_id", "data_fim");

CREATE INDEX IF NOT EXISTS "projetos_cliente_id_idx" ON "projetos"("cliente_id");

CREATE INDEX IF NOT EXISTS "projetos_unidade_id_idx" ON "projetos"("unidade_id");

CREATE INDEX IF NOT EXISTS "projetos_responsavel_id_idx" ON "projetos"("responsavel_id");

CREATE INDEX IF NOT EXISTS "projetos_orcamento_id_idx" ON "projetos"("orcamento_id");

CREATE UNIQUE INDEX IF NOT EXISTS "projetos_empresa_id_numero_key" ON "projetos"("empresa_id", "numero");

CREATE INDEX IF NOT EXISTS "projeto_etapas_projeto_id_ordem_idx" ON "projeto_etapas"("projeto_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_etapas_tecnico_id_idx" ON "projeto_etapas"("tecnico_id");

CREATE INDEX IF NOT EXISTS "projeto_etapas_equipe_id_idx" ON "projeto_etapas"("equipe_id");

CREATE INDEX IF NOT EXISTS "projeto_etapas_tipo_os_id_idx" ON "projeto_etapas"("tipo_os_id");

CREATE INDEX IF NOT EXISTS "projeto_documentos_projeto_id_ativo_idx" ON "projeto_documentos"("projeto_id", "ativo");

CREATE INDEX IF NOT EXISTS "projeto_documentos_empresa_id_idx" ON "projeto_documentos"("empresa_id");

CREATE INDEX IF NOT EXISTS "projeto_historico_projeto_id_criado_em_idx" ON "projeto_historico"("projeto_id", "criado_em");

CREATE UNIQUE INDEX IF NOT EXISTS "projeto_modelos_empresa_id_nome_key" ON "projeto_modelos"("empresa_id", "nome");

CREATE INDEX IF NOT EXISTS "projeto_modelo_etapas_modelo_id_ordem_idx" ON "projeto_modelo_etapas"("modelo_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_modelo_etapas_tipo_os_id_idx" ON "projeto_modelo_etapas"("tipo_os_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_empresa_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_cliente_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_unidade_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_responsavel_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_criado_por_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_criado_por_id_fkey"
      FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projetos_orcamento_id_fkey' AND conrelid = to_regclass('"projetos"')) THEN
    ALTER TABLE "projetos" ADD CONSTRAINT "projetos_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_etapas_projeto_id_fkey' AND conrelid = to_regclass('"projeto_etapas"')) THEN
    ALTER TABLE "projeto_etapas" ADD CONSTRAINT "projeto_etapas_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_etapas_tecnico_id_fkey' AND conrelid = to_regclass('"projeto_etapas"')) THEN
    ALTER TABLE "projeto_etapas" ADD CONSTRAINT "projeto_etapas_tecnico_id_fkey"
      FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_etapas_equipe_id_fkey' AND conrelid = to_regclass('"projeto_etapas"')) THEN
    ALTER TABLE "projeto_etapas" ADD CONSTRAINT "projeto_etapas_equipe_id_fkey"
      FOREIGN KEY ("equipe_id") REFERENCES "equipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_etapas_tipo_os_id_fkey' AND conrelid = to_regclass('"projeto_etapas"')) THEN
    ALTER TABLE "projeto_etapas" ADD CONSTRAINT "projeto_etapas_tipo_os_id_fkey"
      FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_documentos_projeto_id_fkey' AND conrelid = to_regclass('"projeto_documentos"')) THEN
    ALTER TABLE "projeto_documentos" ADD CONSTRAINT "projeto_documentos_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_historico_projeto_id_fkey' AND conrelid = to_regclass('"projeto_historico"')) THEN
    ALTER TABLE "projeto_historico" ADD CONSTRAINT "projeto_historico_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_modelos_empresa_id_fkey' AND conrelid = to_regclass('"projeto_modelos"')) THEN
    ALTER TABLE "projeto_modelos" ADD CONSTRAINT "projeto_modelos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_modelo_etapas_modelo_id_fkey' AND conrelid = to_regclass('"projeto_modelo_etapas"')) THEN
    ALTER TABLE "projeto_modelo_etapas" ADD CONSTRAINT "projeto_modelo_etapas_modelo_id_fkey"
      FOREIGN KEY ("modelo_id") REFERENCES "projeto_modelos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_modelo_etapas_tipo_os_id_fkey' AND conrelid = to_regclass('"projeto_modelo_etapas"')) THEN
    ALTER TABLE "projeto_modelo_etapas" ADD CONSTRAINT "projeto_modelo_etapas_tipo_os_id_fkey"
      FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
