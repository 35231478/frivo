-- Licitações, fase 1 (PR C): as DATAS CRÍTICAS do cartão — esclarecimento, impugnação, visita, envio da proposta,
-- recurso, contrarrazões, assinatura ou outra — com o responsável e o "concluída".
--
--   Tabela NOVA: "licitacao_datas" (nasce vazia). Depende de "licitacoes" (prisma/sql/2027-05-09_licitacoes.sql),
--   que já precisa estar no banco.
--   Nenhuma permissão nova: usa a "licitacao" (Visualizar para ver; Editar para criar, alterar, concluir e excluir).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e as chaves estrangeiras só se
-- ainda não existem. Nenhuma tabela existente muda. Nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-10_licitacao_datas.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "licitacao_datas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "licitacao_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT,
    "quando" TIMESTAMP(3) NOT NULL,
    "tem_hora" BOOLEAN NOT NULL DEFAULT true,
    "responsavel_id" TEXT,
    "concluida_em" TIMESTAMP(3),
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licitacao_datas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "licitacao_datas_empresa_id_quando_idx" ON "licitacao_datas"("empresa_id", "quando");
CREATE INDEX IF NOT EXISTS "licitacao_datas_licitacao_id_idx" ON "licitacao_datas"("licitacao_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_datas_empresa_id_fkey' AND conrelid = to_regclass('"licitacao_datas"')
  ) THEN
    ALTER TABLE "licitacao_datas" ADD CONSTRAINT "licitacao_datas_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_datas_licitacao_id_fkey' AND conrelid = to_regclass('"licitacao_datas"')
  ) THEN
    ALTER TABLE "licitacao_datas" ADD CONSTRAINT "licitacao_datas_licitacao_id_fkey"
      FOREIGN KEY ("licitacao_id") REFERENCES "licitacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'licitacao_datas_responsavel_id_fkey' AND conrelid = to_regclass('"licitacao_datas"')
  ) THEN
    ALTER TABLE "licitacao_datas" ADD CONSTRAINT "licitacao_datas_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
