-- Decisões do dono do produto (22/12/2026): corrigir e apagar por 15 minutos, e trocar a decisão da comissão.
--  - os_comentarios.apagada_em: a mensagem do chat apagada pelo autor ("Mensagem apagada");
--  - os_comentarios_externos.editado_em: a resposta do cliente corrigida no portal;
--  - comissao_revisao_trocas: quem trocou a decisão da revisão antes de o mês fechar.
-- Só cria coluna, tabela, índice e ligação; nada é apagado, renomeado nem preenchido. Pode rodar mais de uma vez.
-- Precisa rodar ANTES de publicar o código que lê estas colunas.

BEGIN;

ALTER TABLE "os_comentarios" ADD COLUMN IF NOT EXISTS "apagada_em" TIMESTAMP(3);

ALTER TABLE "os_comentarios_externos" ADD COLUMN IF NOT EXISTS "editado_em" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "comissao_revisao_trocas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "revisao_id" TEXT NOT NULL,
    "de" TEXT NOT NULL,
    "para" TEXT NOT NULL,
    "motivo_anterior" TEXT,
    "decidido_por_anterior" TEXT,
    "decidido_em_anterior" TIMESTAMP(3),
    "motivo" TEXT NOT NULL,
    "por_id" TEXT,
    "por_nome" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comissao_revisao_trocas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "comissao_revisao_trocas_empresa_id_idx"
    ON "comissao_revisao_trocas" ("empresa_id");
CREATE INDEX IF NOT EXISTS "comissao_revisao_trocas_revisao_id_criado_em_idx"
    ON "comissao_revisao_trocas" ("revisao_id", "criado_em");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"comissao_revisao_trocas"') AND conname = 'comissao_revisao_trocas_empresa_id_fkey') THEN
        ALTER TABLE "comissao_revisao_trocas"
            ADD CONSTRAINT "comissao_revisao_trocas_empresa_id_fkey"
            FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = to_regclass('"comissao_revisao_trocas"') AND conname = 'comissao_revisao_trocas_revisao_id_fkey') THEN
        ALTER TABLE "comissao_revisao_trocas"
            ADD CONSTRAINT "comissao_revisao_trocas_revisao_id_fkey"
            FOREIGN KEY ("revisao_id") REFERENCES "comissao_revisoes" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

COMMIT;
