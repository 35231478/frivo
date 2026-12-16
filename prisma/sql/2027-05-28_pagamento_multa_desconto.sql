-- DETALHE DO LANÇAMENTO, PR D (docs/financeiro/detalhe-do-lancamento.md): o "Informar pagamento" do Contas a pagar
-- com Juros, Multa e Desconto separados, como o do Conta Azul (p02). O pagamento já tinha "juros_multa" (juros e multa
-- juntos, D11). Faltavam:
--
--   "pagamentos_conta_pagar"."multa"     (DECIMAL(12,2), NOT NULL, padrão 0)  a parte de "juros_multa" que é multa.
--                                                                            "juros_multa" continua sendo a soma
--                                                                            (juros = juros_multa - multa).
--   "pagamentos_conta_pagar"."desconto"  (DECIMAL(12,2), NOT NULL, padrão 0)  o desconto que o fornecedor deu na
--                                                                            quitação: sai do total da conta, como os
--                                                                            juros e a multa entram nele (D11).
--
-- "valor" continua sendo o dinheiro que saiu do banco (saldo + juros + multa - desconto): extrato, saldo da conta
-- bancária, conciliação e fluxo de caixa não mudam.
--
-- Os pagamentos que já existem ficam com 0 nas duas colunas (o que tinham de juros e multa continua em "juros_multa",
-- contado como juros). Nenhum dado é copiado nem recalculado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, nenhum UPDATE,
-- nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-28_pagamento_multa_desconto.sql

BEGIN;

ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "multa" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0;

COMMIT;
