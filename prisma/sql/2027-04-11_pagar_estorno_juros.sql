-- DECISÕES D10 e D11 (auditoria 05/12, F16): contas a pagar, estorno de pagamento e pagamento acima do saldo.
--
--   "pagamentos_conta_pagar" (tabela existente) ganha colunas NOVAS, todas opcionais (nascem nulas):
--     - "juros_multa"      (D11) a parte do pagamento que passou do saldo, lançada como juros ou multa. Ela é somada
--                          ao total da conta no momento do pagamento. Nula = pagou até o saldo (como hoje).
--     - "estornado_em"     (D10) quando o pagamento foi estornado. Nulo = pagamento valendo.
--     - "motivo_estorno"   (D10) o motivo informado no estorno (obrigatório na tela e na rota).
--     - "estornado_por_id" (D10) quem estornou (usuarios.id; se o usuário for apagado, fica nulo).
--   O pagamento estornado NÃO é apagado: fica no histórico da conta, riscado, e sai das somas.
--   Os pagamentos que já existem ficam com as quatro colunas nulas: continuam valendo, sem juros.
--   Chave estrangeira só na coluna nova "estornado_por_id".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS e a chave
-- estrangeira só se ainda não existe. Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhum dado existente muda.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-11_pagar_estorno_juros.sql

BEGIN;

ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "juros_multa" DECIMAL(12,2);
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "estornado_em" TIMESTAMP(3);
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "motivo_estorno" TEXT;
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "estornado_por_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pagamentos_conta_pagar_estornado_por_id_fkey' AND conrelid = to_regclass('pagamentos_conta_pagar')) THEN
    ALTER TABLE "pagamentos_conta_pagar" ADD CONSTRAINT "pagamentos_conta_pagar_estornado_por_id_fkey" FOREIGN KEY ("estornado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
