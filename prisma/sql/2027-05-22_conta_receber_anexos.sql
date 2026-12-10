-- ANEXOS DA RECEITA, PR 5 (docs/contas-receber/proposta.md, Parte 1, seção 1.2 "Observações e Anexo"): PDF e imagens
-- na conta a receber, mais de um por conta, com o arquivo FORA do banco (docs/arquivos-fora-do-banco.md).
--
--   "conta_receber_anexos" (nova)   uma linha por arquivo: nome, tipo (lido dos bytes), tamanho e onde o arquivo mora.
--                                   No desenho de "os_anexos" e "orcamento_anexos": o arquivo vai para o armazenamento
--                                   privado e a linha guarda a chave ("chave_arquivo"), o sha256 conferido e o
--                                   "conteudo" vazio. Sem armazenamento (ou se ele falhar), o arquivo fica em
--                                   "conteudo" e a linha sai com "arquivo_pendente" = true, para migrar depois.
--
--   FKs: empresa e conta em CASCADE (a conta sai, os anexos dela saem junto); quem enviou em SET NULL (apagar o usuário
--   não apaga o anexo).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE … IF NOT EXISTS e FKs guardadas por conrelid. Nenhum
-- INSERT, nenhum UPDATE: a tabela nasce vazia e nenhuma conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-22_conta_receber_anexos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conta_receber_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_receber_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conta_receber_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "conta_receber_anexos_conta_receber_id_idx"
    ON "conta_receber_anexos" ("conta_receber_id");
CREATE INDEX IF NOT EXISTS "conta_receber_anexos_empresa_id_idx"
    ON "conta_receber_anexos" ("empresa_id");
CREATE INDEX IF NOT EXISTS "conta_receber_anexos_chave_arquivo_idx"
    ON "conta_receber_anexos" ("chave_arquivo");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_receber_anexos"') AND conname = 'conta_receber_anexos_empresa_id_fkey') THEN
        ALTER TABLE "conta_receber_anexos"
            ADD CONSTRAINT "conta_receber_anexos_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_receber_anexos"') AND conname = 'conta_receber_anexos_conta_receber_id_fkey') THEN
        ALTER TABLE "conta_receber_anexos"
            ADD CONSTRAINT "conta_receber_anexos_conta_receber_id_fkey"
            FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"conta_receber_anexos"') AND conname = 'conta_receber_anexos_criado_por_id_fkey') THEN
        ALTER TABLE "conta_receber_anexos"
            ADD CONSTRAINT "conta_receber_anexos_criado_por_id_fkey"
            FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
