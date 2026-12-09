-- Varredura operacional, PR 6 (anotação do Edione): as despesas do veículo com vencimento (seguro, IPVA, licenciamento)
-- geram a conta a pagar e avisam em Pendências X dias antes (padrão 30).
--
--   "veiculo_documentos"."valor": o valor da despesa (NUMERIC 12,2, aceita vazio). Com valor e vencimento, o sistema
--   gera a conta a pagar do documento. Vazio = só o documento, como hoje.
--   "veiculo_documentos"."conta_pagar_id": a conta a pagar gerada pelo documento (aceita vazio, sem FK: a conta é do
--   Financeiro; cancelada ou apagada, o vínculo é ignorado).
--   "configuracoes"."veiculo_aviso_dias": quantos dias antes do vencimento os documentos do veículo entram em Pendências
--   e no sino. Padrão de fábrica 30, o prazo fixo de hoje.
--
-- Aditivo e idempotente: só ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE.
-- Os documentos existentes ficam sem valor e sem conta: nenhuma conta a pagar nasce sozinha com este arquivo; a conta
-- só nasce quando alguém informa o valor no documento e salva o veículo. As empresas existentes recebem 30 dias, o
-- mesmo prazo de antes.
--
-- Prévia ANTES (somente leitura): os documentos que poderiam receber valor
--   SELECT d.tipo, count(*) FROM veiculo_documentos d WHERE d.tipo IN ('SEGURO','IPVA','CRLV') GROUP BY d.tipo;
--
-- Conferência DEPOIS:
--   SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
--    WHERE (table_name = 'veiculo_documentos' AND column_name IN ('valor','conta_pagar_id'))
--       OR (table_name = 'configuracoes' AND column_name = 'veiculo_aviso_dias');
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-11_veiculo_despesas_vencimento.sql

BEGIN;

ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "valor" DECIMAL(12,2);
ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "conta_pagar_id" TEXT;
CREATE INDEX IF NOT EXISTS "veiculo_documentos_conta_pagar_id_idx" ON "veiculo_documentos"("conta_pagar_id");

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "veiculo_aviso_dias" INTEGER NOT NULL DEFAULT 30;

COMMIT;
