-- MANUTENÇÃO DE VEÍCULO NO FINANCEIRO (D-44, aprovado pelo Edione em 23/12): o botão "Lançar no financeiro".
--
--   "veiculo_manutencoes" (colunas novas, as duas aceitam vazio)
--      "fornecedor_id"      a oficina ou a loja (cadastro de fornecedores); apagar o fornecedor só esvazia a coluna
--      "conta_pagar_id"     a conta a pagar lançada por esta manutenção. Sem FK, como em "veiculo_documentos": a conta
--                           é do Financeiro; cancelada ou apagada, o vínculo é ignorado e a manutenção pode ser lançada
--                           de novo
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum INSERT, UPDATE ou DELETE: as manutenções que já existem
-- ficam sem fornecedor e sem conta, e nenhuma conta a pagar nasce com este arquivo. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-13_manutencao_veiculo_financeiro.sql

BEGIN;

ALTER TABLE "veiculo_manutencoes"
    ADD COLUMN IF NOT EXISTS "fornecedor_id" TEXT,
    ADD COLUMN IF NOT EXISTS "conta_pagar_id" TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'veiculo_manutencoes_fornecedor_id_fkey') THEN
        ALTER TABLE "veiculo_manutencoes" ADD CONSTRAINT "veiculo_manutencoes_fornecedor_id_fkey"
            FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "veiculo_manutencoes_fornecedor_id_idx" ON "veiculo_manutencoes"("fornecedor_id");
CREATE INDEX IF NOT EXISTS "veiculo_manutencoes_conta_pagar_id_idx" ON "veiculo_manutencoes"("conta_pagar_id");

COMMIT;
