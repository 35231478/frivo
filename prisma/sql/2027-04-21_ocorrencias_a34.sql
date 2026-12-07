-- SEGUNDA RODADA, ITEM 2 (A34): OCORRÊNCIAS.
--
--   "pmoc_ocorrencias" passa a guardar também as ocorrências FORA do PMOC (equipamento parado, em atenção, reclamação
--   do cliente, impedimento em campo):
--     - "pmoc_id" deixa de ser obrigatório (ALTER COLUMN ... DROP NOT NULL). Só RELAXA a regra: nenhuma linha muda,
--       as não conformidades do PMOC continuam todas com o plano. É a única linha deste arquivo que não é ADD/CREATE.
--     - colunas NOVAS, todas anuláveis (as linhas que já existem ficam vazias = não conformidade do PMOC, como sempre):
--       "tipo", "cliente_id", "unidade_id", "etapa", "etapa_em", "dispensada_em", "dispensa_motivo",
--       "dispensada_por_id", "confirmar_os_id", "confirmar_em", "reincidente_de_id", "indicada_por_tecnico_id",
--       "chave_origem" (única), "escalonada_em", "lembrete_em"; e "responsaveis" (lista, padrão vazia).
--
--   "configuracoes": colunas NOVAS com o padrão de fábrica (as linhas que já existem ficam nele):
--     - "ocorrencias_ligadas" (padrão true): abertura automática, painel, contador, avisos e seção do portal;
--     - "ocorrencias_ligadas_em" (padrão: o momento em que o SQL roda): visita concluída antes disso NÃO abre
--       ocorrência (nada retroativo);
--     - "ocorrencias_reincidencia_dias" (90): voltou em até 90 dias depois de resolvida = reincidente;
--     - lembretes por etapa, em dias: "ocorrencias_lembrete_orcar_dias" (2), "ocorrencias_lembrete_enviado_dias" (7),
--       "ocorrencias_lembrete_aprovado_dias" (3), "ocorrencias_lembrete_recusado_dias" (30);
--     - "ocorrencias_comissao_indicacao" (padrão false): comissão por indicação do técnico desligada;
--     - "ocorrencias_portal_atencao" (padrão true): o portal mostra "Equipamentos que precisam de atenção";
--     - "ocorrencias_portal_reclamacao" (padrão true): o portal aceita "Registrar reclamação".
--
--   Tabelas NOVAS (nascem vazias):
--     - "ocorrencia_eventos": o histórico de cada ocorrência fora do PMOC;
--     - "ocorrencia_regras": a tabela "Quem trata" por tipo (Configurações › Ocorrências). Sem linha = o padrão de
--       fábrica (Parado, Atenção e Impedimento: Encarregado, escalonando para Gestor em 7 dias; Reclamação: Gestor).
--   Apagar a empresa apaga as linhas (CASCADE); apagar a ocorrência apaga o histórico dela.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se ainda não existem. Nenhum UPDATE, nenhum DELETE, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-21_ocorrencias_a34.sql

BEGIN;

ALTER TABLE "pmoc_ocorrencias" ALTER COLUMN "pmoc_id" DROP NOT NULL;

ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "cliente_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "unidade_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "etapa" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "etapa_em" TIMESTAMP(3);
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "dispensada_em" TIMESTAMP(3);
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "dispensa_motivo" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "dispensada_por_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "confirmar_os_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "confirmar_em" TIMESTAMP(3);
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "reincidente_de_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "indicada_por_tecnico_id" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "chave_origem" TEXT;
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "responsaveis" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "escalonada_em" TIMESTAMP(3);
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "lembrete_em" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "pmoc_ocorrencias_chave_origem_key" ON "pmoc_ocorrencias"("chave_origem");
CREATE INDEX IF NOT EXISTS "pmoc_ocorrencias_empresa_id_tipo_etapa_idx" ON "pmoc_ocorrencias"("empresa_id", "tipo", "etapa");

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_ligadas" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_ligadas_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_reincidencia_dias" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_lembrete_orcar_dias" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_lembrete_enviado_dias" INTEGER NOT NULL DEFAULT 7;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_lembrete_aprovado_dias" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_lembrete_recusado_dias" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_comissao_indicacao" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_portal_atencao" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "ocorrencias_portal_reclamacao" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "ocorrencia_eventos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ocorrencia_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "situacao_equipamento" TEXT,
    "ordem_servico_id" TEXT,
    "atividade_id" TEXT,
    "usuario_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ocorrencia_eventos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ocorrencia_eventos_ocorrencia_id_criado_em_idx" ON "ocorrencia_eventos"("ocorrencia_id", "criado_em");
CREATE INDEX IF NOT EXISTS "ocorrencia_eventos_atividade_id_idx" ON "ocorrencia_eventos"("atividade_id");

CREATE TABLE IF NOT EXISTS "ocorrencia_regras" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "responsavel" TEXT NOT NULL,
    "papel" TEXT,
    "usuario_id" TEXT,
    "escalona_papel" TEXT,
    "escalona_dias" INTEGER,
    "aviso_sino" BOOLEAN NOT NULL DEFAULT true,
    "aviso_push" BOOLEAN NOT NULL DEFAULT true,
    "aviso_resumo" BOOLEAN NOT NULL DEFAULT false,
    "orcamento_responsavel" TEXT,
    "orcamento_papel" TEXT,
    "orcamento_usuario_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ocorrencia_regras_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ocorrencia_regras_empresa_id_tipo_key" ON "ocorrencia_regras"("empresa_id", "tipo");

DO $$ BEGIN
  -- a chave desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_ocorrencias_cliente_id_fkey' AND conrelid = '"pmoc_ocorrencias"'::regclass) THEN
    ALTER TABLE "pmoc_ocorrencias" ADD CONSTRAINT "pmoc_ocorrencias_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_ocorrencias_unidade_id_fkey' AND conrelid = '"pmoc_ocorrencias"'::regclass) THEN
    ALTER TABLE "pmoc_ocorrencias" ADD CONSTRAINT "pmoc_ocorrencias_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_ocorrencias_confirmar_os_id_fkey' AND conrelid = '"pmoc_ocorrencias"'::regclass) THEN
    ALTER TABLE "pmoc_ocorrencias" ADD CONSTRAINT "pmoc_ocorrencias_confirmar_os_id_fkey"
      FOREIGN KEY ("confirmar_os_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pmoc_ocorrencias_reincidente_de_id_fkey' AND conrelid = '"pmoc_ocorrencias"'::regclass) THEN
    ALTER TABLE "pmoc_ocorrencias" ADD CONSTRAINT "pmoc_ocorrencias_reincidente_de_id_fkey"
      FOREIGN KEY ("reincidente_de_id") REFERENCES "pmoc_ocorrencias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ocorrencia_eventos_empresa_id_fkey' AND conrelid = '"ocorrencia_eventos"'::regclass) THEN
    ALTER TABLE "ocorrencia_eventos" ADD CONSTRAINT "ocorrencia_eventos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ocorrencia_eventos_ocorrencia_id_fkey' AND conrelid = '"ocorrencia_eventos"'::regclass) THEN
    ALTER TABLE "ocorrencia_eventos" ADD CONSTRAINT "ocorrencia_eventos_ocorrencia_id_fkey"
      FOREIGN KEY ("ocorrencia_id") REFERENCES "pmoc_ocorrencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ocorrencia_regras_empresa_id_fkey' AND conrelid = '"ocorrencia_regras"'::regclass) THEN
    ALTER TABLE "ocorrencia_regras" ADD CONSTRAINT "ocorrencia_regras_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
