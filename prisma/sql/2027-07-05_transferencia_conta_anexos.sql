-- ANEXO DA TRANSFERÊNCIA ENTRE CONTAS (paridade com o Conta Azul, linha 84 de docs/financeiro/diferencas-conta-azul.csv):
-- o comprovante em PDF ou imagem na transferência, mais de um por transferência, com o arquivo FORA do banco
-- (docs/arquivos-fora-do-banco.md). O mesmo desenho de "conta_pagar_anexos" (2027-05-23).
--
--   "transferencia_conta_anexos" (nova)   uma linha por arquivo: nome, tipo (lido dos bytes), tamanho e onde o arquivo
--                                 mora. O arquivo vai para o armazenamento privado e a linha guarda a chave
--                                 ("chave_arquivo"), o sha256 conferido e o "conteudo" vazio. Sem armazenamento (ou se
--                                 ele falhar), o arquivo fica em "conteudo" e a linha sai com "arquivo_pendente" = true.
--
--   FKs: empresa e transferência em CASCADE; quem enviou em SET NULL.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: a tabela nasce vazia e nenhuma transferência muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_transferencia_conta_anexos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "transferencia_conta_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "transferencia_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transferencia_conta_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "transferencia_conta_anexos_transferencia_id_idx"
    ON "transferencia_conta_anexos" ("transferencia_id");
CREATE INDEX IF NOT EXISTS "transferencia_conta_anexos_empresa_id_idx"
    ON "transferencia_conta_anexos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "transferencia_conta_anexos_chave_arquivo_idx"
    ON "transferencia_conta_anexos" ("chave_arquivo");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencia_conta_anexos"') AND conname = 'transferencia_conta_anexos_empresa_id_fkey') THEN
        ALTER TABLE "transferencia_conta_anexos"
            ADD CONSTRAINT "transferencia_conta_anexos_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencia_conta_anexos"') AND conname = 'transferencia_conta_anexos_transferencia_id_fkey') THEN
        ALTER TABLE "transferencia_conta_anexos"
            ADD CONSTRAINT "transferencia_conta_anexos_transferencia_id_fkey"
            FOREIGN KEY ("transferencia_id") REFERENCES "transferencias_contas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"transferencia_conta_anexos"') AND conname = 'transferencia_conta_anexos_criado_por_id_fkey') THEN
        ALTER TABLE "transferencia_conta_anexos"
            ADD CONSTRAINT "transferencia_conta_anexos_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
