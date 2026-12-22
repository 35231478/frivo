-- ANEXOS DO FORNECEDOR (paridade com o Conta Azul: anexos e observações no cadastro de cliente e de fornecedor). O cliente
-- já tem anexos ("anexos_clientes") e observações; o fornecedor já tem observações e ganha os anexos aqui, com o mesmo
-- desenho dos anexos da conta a pagar ("conta_pagar_anexos"):
--
--   "fornecedor_anexos" (nova)    uma linha por arquivo: nome, tipo (lido dos bytes), tamanho e onde o arquivo mora.
--                                 O arquivo vai para o armazenamento privado e a linha guarda a chave
--                                 ("chave_arquivo"), o sha256 conferido e o "conteudo" vazio. Sem armazenamento (ou se
--                                 ele falhar), o arquivo fica em "conteudo" e a linha sai com "arquivo_pendente" = true.
--
--   FKs: empresa e fornecedor em CASCADE (o fornecedor sai, os anexos dele saem junto); quem enviou em SET NULL.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: a tabela nasce vazia e nenhum fornecedor muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_fornecedor_anexos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "fornecedor_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "fornecedor_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fornecedor_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fornecedor_anexos_fornecedor_id_idx"
    ON "fornecedor_anexos" ("fornecedor_id");
CREATE INDEX IF NOT EXISTS "fornecedor_anexos_empresa_id_idx"
    ON "fornecedor_anexos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "fornecedor_anexos_chave_arquivo_idx"
    ON "fornecedor_anexos" ("chave_arquivo");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"fornecedor_anexos"') AND conname = 'fornecedor_anexos_empresa_id_fkey') THEN
        ALTER TABLE "fornecedor_anexos"
            ADD CONSTRAINT "fornecedor_anexos_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"fornecedor_anexos"') AND conname = 'fornecedor_anexos_fornecedor_id_fkey') THEN
        ALTER TABLE "fornecedor_anexos"
            ADD CONSTRAINT "fornecedor_anexos_fornecedor_id_fkey"
            FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"fornecedor_anexos"') AND conname = 'fornecedor_anexos_criado_por_id_fkey') THEN
        ALTER TABLE "fornecedor_anexos"
            ADD CONSTRAINT "fornecedor_anexos_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
