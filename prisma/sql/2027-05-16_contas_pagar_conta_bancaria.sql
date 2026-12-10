-- Contas a pagar: a conta de pagamento (de onde o dinheiro sai), do cadastro de Contas bancárias.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
--  1. "contas_pagar"."conta_bancaria_id": a conta de pagamento da despesa (opcional), com índice.
--  2. "pagamentos_conta_pagar"."conta_bancaria_id": a conta de onde saiu cada pagamento (opcional).
--  3. "contas_pagar_recorrencias"."conta_bancaria_id": a conta que a despesa recorrente repete nas ocorrências.
--  As três apontam para "contas_bancarias"("id"); excluir a conta bancária só limpa o vínculo (SET NULL).
-- Nenhuma linha existente muda: as contas e os pagamentos de hoje ficam sem conta, e o texto antigo
-- ("banco") continua onde está. Ligar os pagamentos antigos pelo nome do banco é outro arquivo, opcional
-- (2027-05-16_contas_pagar_conta_bancaria_preencher.sql).

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
CREATE INDEX IF NOT EXISTS "contas_pagar_conta_bancaria_id_idx" ON "contas_pagar"("conta_bancaria_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_conta_bancaria_id_fkey' AND conrelid = '"contas_pagar"'::regclass) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
CREATE INDEX IF NOT EXISTS "pagamentos_conta_pagar_conta_bancaria_id_idx" ON "pagamentos_conta_pagar"("conta_bancaria_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pagamentos_conta_pagar_conta_bancaria_id_fkey' AND conrelid = '"pagamentos_conta_pagar"'::regclass) THEN
    ALTER TABLE "pagamentos_conta_pagar" ADD CONSTRAINT "pagamentos_conta_pagar_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_recorrencias_conta_bancaria_id_fkey' AND conrelid = '"contas_pagar_recorrencias"'::regclass) THEN
    ALTER TABLE "contas_pagar_recorrencias" ADD CONSTRAINT "contas_pagar_recorrencias_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count("conta_bancaria_id") AS com_conta, count(*) AS contas FROM "contas_pagar";
-- SELECT count("conta_bancaria_id") AS com_conta, count(*) AS pagamentos FROM "pagamentos_conta_pagar";
-- SELECT count("conta_bancaria_id") AS com_conta, count(*) AS regras FROM "contas_pagar_recorrencias";
