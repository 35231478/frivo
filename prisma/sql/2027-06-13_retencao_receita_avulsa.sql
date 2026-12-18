-- Retenções na fonte da receita avulsa (Financeiro › Contas a receber › Nova receita).
-- Só ADICIONA colunas, todas opcionais (ou com padrão 0): as contas que já existem não mudam.
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_iss_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_ir_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_pis_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_cofins_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_csll_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "ret_inss_aliquota" DECIMAL(5,2);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "valor_retencoes" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "valor_bruto" DECIMAL(12,2);
