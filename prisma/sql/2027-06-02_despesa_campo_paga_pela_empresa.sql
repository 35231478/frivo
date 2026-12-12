-- DESPESA DE CAMPO PAGA PELA EMPRESA (decisão do dono do produto de 12/12): quando o escritório aprova a despesa da
-- OS paga com dinheiro ou cartão DA EMPRESA, nasce sozinha uma conta a pagar JÁ PAGA na conta ou no cartão usado.
--
--   "despesas_campo"."pagamento_meio"    (TEXT, opcional)  como a empresa pagou, quando o técnico disse no app:
--                                                          DINHEIRO ou CARTAO (validação em lib/tecnico/despesas.ts).
--                                                          Vazio: despesa do bolso, ou lançada antes desta leva.
--   "despesas_campo"."conta_bancaria_id" (TEXT, opcional)  a conta ou o cartão da empresa que pagou (caixa, conta
--                                                          bancária ou cartão de crédito): o escritório escolhe ao
--                                                          lançar pela OS ou confirma na aprovação. Apagar a conta
--                                                          deixa o campo vazio (ON DELETE SET NULL).
--
-- A conta a pagar gerada fica ligada pela coluna que já existe, "despesas_campo"."conta_pagar_id" (1-1): o custo da
-- OS e a conta a pagar são o mesmo registro ligado.
--
-- As despesas que já existem ficam com os dois campos vazios: nada muda nelas, e nenhuma conta a pagar nasce para as
-- já aprovadas.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, o índice e a chave estrangeira
-- novos. Nenhum INSERT, nenhum UPDATE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-02_despesa_campo_paga_pela_empresa.sql

BEGIN;

ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "pagamento_meio" TEXT;
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;

CREATE INDEX IF NOT EXISTS "despesas_campo_conta_bancaria_id_idx" ON "despesas_campo" ("conta_bancaria_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'despesas_campo_conta_bancaria_id_fkey' AND conrelid = '"despesas_campo"'::regclass) THEN
    ALTER TABLE "despesas_campo" ADD CONSTRAINT "despesas_campo_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
