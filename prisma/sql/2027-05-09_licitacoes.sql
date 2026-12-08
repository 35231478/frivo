-- Licitações, fase 1 (decisões de 08/12): o CARTÃO da licitação no quadro — cadastrado à mão (link ou PDF do edital),
-- com a etapa, o responsável, a sessão e o resultado (posição, vencedor, motivo).
--
--   Tabela NOVA: "licitacoes" (nasce vazia).
--   O módulo "licitacoes" nasce DESLIGADO (padraoDesligado no catálogo): nenhuma linha em "empresa_modulos" é criada.
--   A permissão nova é "licitacao" (no singular): a chave antiga "licitacoes" que ainda mora em perfis gravados não
--   concede nada (nenhum UPDATE em "perfis_acesso").
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as chaves estrangeiras só se
-- ainda não existem. Nenhuma tabela existente muda. Nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-09_licitacoes.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "licitacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "orgao" TEXT NOT NULL,
    "objeto" TEXT NOT NULL,
    "modalidade" TEXT,
    "regulamento" TEXT,
    "portal" TEXT,
    "link_edital" TEXT,
    "valor_estimado" DECIMAL(14,2),
    "valor_proposta" DECIMAL(14,2),
    "sessao_em" TIMESTAMP(3),
    "etapa" TEXT NOT NULL DEFAULT 'TRIAGEM',
    "responsavel_id" TEXT,
    "observacao" TEXT,
    "arquivo_nome" TEXT,
    "arquivo_tipo" TEXT,
    "arquivo_tamanho" INTEGER,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "posicao" INTEGER,
    "valor_vencedor" DECIMAL(14,2),
    "vencedor" TEXT,
    "motivo" TEXT,
    "resultado_obs" TEXT,
    "encerrada_em" TIMESTAMP(3),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licitacoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "licitacoes_empresa_id_etapa_idx" ON "licitacoes"("empresa_id", "etapa");
CREATE INDEX IF NOT EXISTS "licitacoes_empresa_id_sessao_em_idx" ON "licitacoes"("empresa_id", "sessao_em");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacoes_empresa_id_fkey' AND conrelid = to_regclass('"licitacoes"')
  ) THEN
    ALTER TABLE "licitacoes" ADD CONSTRAINT "licitacoes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacoes_responsavel_id_fkey' AND conrelid = to_regclass('"licitacoes"')
  ) THEN
    ALTER TABLE "licitacoes" ADD CONSTRAINT "licitacoes_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
