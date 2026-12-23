-- ANEXOS EXCLUÍDOS: o "Recuperar" dos anexos do cliente, do fornecedor, do contrato, do orçamento, da OS e das contas.
--
--   "anexos_excluidos" (nova)    ao excluir, a linha do anexo vem para cá com o arquivo (ou a chave dele no
--                                armazenamento) e as demais colunas em "dados". Recuperar devolve a linha com o mesmo id.
--                                O que passa de 30 dias sai daqui quando a empresa exclui outro anexo.
--
--   FKs: empresa em CASCADE; quem excluiu em SET NULL.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: a tabela nasce vazia. Não usa `prisma migrate`.
--
-- Rodar ANTES de publicar, no banco de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-04_anexos_excluidos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "anexos_excluidos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "dono_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "dados" JSONB NOT NULL,
    "excluido_por_id" TEXT,
    "excluido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anexos_excluidos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "anexos_excluidos_empresa_id_origem_dono_id_idx"
    ON "anexos_excluidos" ("empresa_id", "origem", "dono_id");
CREATE INDEX IF NOT EXISTS "anexos_excluidos_chave_arquivo_idx"
    ON "anexos_excluidos" ("chave_arquivo");
CREATE INDEX IF NOT EXISTS "anexos_excluidos_excluido_em_idx"
    ON "anexos_excluidos" ("excluido_em");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"anexos_excluidos"') AND conname = 'anexos_excluidos_empresa_id_fkey') THEN
        ALTER TABLE "anexos_excluidos"
            ADD CONSTRAINT "anexos_excluidos_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"anexos_excluidos"') AND conname = 'anexos_excluidos_excluido_por_id_fkey') THEN
        ALTER TABLE "anexos_excluidos"
            ADD CONSTRAINT "anexos_excluidos_excluido_por_id_fkey"
            FOREIGN KEY ("excluido_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
