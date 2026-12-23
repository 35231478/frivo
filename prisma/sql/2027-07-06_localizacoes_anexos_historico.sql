-- LOCALIZAÇÕES (comparação com o Field, linha 2): a ficha do local ganha as abas Anexos e Histórico.
--
--   "unidade_anexos" (nova)       um arquivo por linha, com o mesmo desenho dos anexos do fornecedor.
--   "unidade_alteracoes" (nova)   quem mudou o quê no cadastro do local, com o mesmo desenho do histórico do cliente.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: as tabelas nascem vazias e nenhum local muda. Não usa `prisma migrate`.
--
-- Sem este SQL, a ficha do local abre: Anexos diz que ainda não está disponível e o Histórico mostra só a criação.

BEGIN;

CREATE TABLE IF NOT EXISTS "unidade_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "unidade_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unidade_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "unidade_anexos_unidade_id_idx"
    ON "unidade_anexos" ("unidade_id");
CREATE INDEX IF NOT EXISTS "unidade_anexos_empresa_id_idx"
    ON "unidade_anexos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "unidade_anexos_chave_arquivo_idx"
    ON "unidade_anexos" ("chave_arquivo");

CREATE TABLE IF NOT EXISTS "unidade_alteracoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "unidade_id" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "usuario_id" TEXT,
    "usuario_nome" TEXT,
    "alteracoes" JSONB NOT NULL DEFAULT '[]',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unidade_alteracoes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "unidade_alteracoes_unidade_id_criado_em_idx"
    ON "unidade_alteracoes" ("unidade_id", "criado_em");
CREATE INDEX IF NOT EXISTS "unidade_alteracoes_empresa_id_idx"
    ON "unidade_alteracoes" ("empresa_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"unidade_anexos"') AND conname = 'unidade_anexos_empresa_id_fkey') THEN
        ALTER TABLE "unidade_anexos"
            ADD CONSTRAINT "unidade_anexos_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"unidade_anexos"') AND conname = 'unidade_anexos_unidade_id_fkey') THEN
        ALTER TABLE "unidade_anexos"
            ADD CONSTRAINT "unidade_anexos_unidade_id_fkey"
            FOREIGN KEY ("unidade_id") REFERENCES "unidades" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"unidade_anexos"') AND conname = 'unidade_anexos_criado_por_id_fkey') THEN
        ALTER TABLE "unidade_anexos"
            ADD CONSTRAINT "unidade_anexos_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"unidade_alteracoes"') AND conname = 'unidade_alteracoes_unidade_id_fkey') THEN
        ALTER TABLE "unidade_alteracoes"
            ADD CONSTRAINT "unidade_alteracoes_unidade_id_fkey"
            FOREIGN KEY ("unidade_id") REFERENCES "unidades" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
