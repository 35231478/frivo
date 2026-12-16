-- Integrações bancárias (docs/boletos/levantamento.md, PR 1): quando o aviso de pagamento (webhook) ficou
-- registrado no banco, para o cartão do banco mostrar se o banco sabe para onde avisar.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- "integracoes_inter", uma coluna nova, vazia: "webhook_registrado_em". Nenhuma linha existente muda.

BEGIN;

ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "webhook_registrado_em" TIMESTAMP(3);

COMMIT;

-- Conferência (só leitura): a coluna existe e está vazia logo depois de rodar.
-- SELECT count(*) AS integracoes, count("webhook_registrado_em") AS com_aviso_registrado FROM "integracoes_inter";
