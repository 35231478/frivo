-- Frete da venda (lote 2 das diferenças do Conta Azul, linha 348): o frete é uma despesa do orçamento marcada como frete.
-- Só aditivo e idempotente. Aplicar ANTES do merge.
ALTER TABLE "orcamento_despesas" ADD COLUMN IF NOT EXISTS "frete" BOOLEAN NOT NULL DEFAULT false;
