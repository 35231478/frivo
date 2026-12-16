-- Boletos (docs/boletos/levantamento.md, PR 2): por qual banco o boleto da conta a receber saiu, para a consulta,
-- o cancelamento, o PDF, o link e a baixa irem ao banco certo quando houver mais de um.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- "contas_receber", uma coluna nova, vazia: "boleto_banco" ('INTER', 'ITAU', ...). Vazio = Banco Inter: todos os
-- boletos emitidos até hoje continuam indo ao Inter, sem precisar preencher nada. Nenhuma linha existente muda.

BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "boleto_banco" VARCHAR(20);

COMMIT;

-- Conferência (só leitura): a coluna existe e está vazia logo depois de rodar.
-- SELECT count(*) FILTER (WHERE "boleto_id" IS NOT NULL) AS com_boleto, count("boleto_banco") AS com_banco FROM "contas_receber";
