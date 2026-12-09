-- Boleto pago: a baixa pelo valor que o banco recebeu de verdade.
--
--   "conta_receber_recebimentos"."juros_multa": juros e multa que o banco recebeu além do valor da conta
--   (boleto pago depois do vencimento). Não abate a conta; entra no dinheiro recebido.
--   "conta_receber_recebimentos"."desconto": o quanto o banco recebeu a menos (boleto pago com desconto).
--   A conta quita assim mesmo.
--   O dinheiro que entrou = valor + juros_multa - desconto.
--
-- NOT NULL com DEFAULT 0: os recebimentos que já existem ficam com zero nas duas, ou seja, exatamente como
-- eram contados antes. Nenhum recebimento, conta ou saldo é alterado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): DUAS colunas novas.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-09_recebimento_juros_desconto.sql

BEGIN;

ALTER TABLE "conta_receber_recebimentos" ADD COLUMN IF NOT EXISTS "juros_multa" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "conta_receber_recebimentos" ADD COLUMN IF NOT EXISTS "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0;

COMMIT;
