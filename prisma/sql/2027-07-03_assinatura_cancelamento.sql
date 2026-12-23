-- Assinatura do Frivo: o cancelamento (pelo painel do Frivo ou no painel do Asaas).
-- Só aditivo e idempotente: duas colunas novas, vazias, em assinaturas_frivo. Nenhuma linha muda.
--   cancelada_em: quando foi cancelada;
--   acesso_ate:   o último dia de uso normal (o fim do mês pago); depois, somente leitura.
BEGIN;

ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "cancelada_em" TIMESTAMP(3);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "acesso_ate" DATE;

COMMIT;
