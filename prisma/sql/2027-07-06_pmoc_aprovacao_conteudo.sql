-- D-29 (PMOC): o que o responsável técnico aprovou no mês, para dizer o que mudou depois. Só aditivo e idempotente.
-- Precisa da tabela criada em 2027-07-04_pmoc_laudo_valores_e_aprovacao_mes.sql (já aplicado).
-- Aprovação gravada antes desta coluna fica sem o conteúdo: segue como "Aprovado", sem comparar.
ALTER TABLE "pmoc_aprovacoes_mes" ADD COLUMN IF NOT EXISTS "conteudo" JSONB;
