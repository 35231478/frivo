-- Assinatura do Frivo: a empresa cancela pela própria tela (Configurações › Plano e assinatura).
-- Só aditivo e idempotente: 2 colunas novas em assinaturas_frivo, vazias. Nenhum dado existente muda.
--  - cancelada_por: EMPRESA, FRIVO ou ASAAS (quem cancelou);
--  - cancelamento_motivo: o motivo, opcional, que a empresa escreveu ao cancelar.
BEGIN;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "cancelada_por" VARCHAR(20);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "cancelamento_motivo" TEXT;
COMMIT;
