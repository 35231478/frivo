-- Assinatura do Frivo: a tela Plano e faturamento em abas (Configurações › Plano e faturamento).
-- Só aditivo e idempotente: 5 colunas novas, vazias. Nenhum dado existente muda.
--  - cobrancas_frivo.plano_nome e valor_cheio_centavos: o plano e o preço sem desconto de cada fatura (histórico);
--  - cobrancas_frivo.cartao_bandeira e cartao_final: a bandeira e os 4 últimos dígitos. O número completo não existe aqui;
--  - assinaturas_frivo.email_cobranca: o e-mail que recebe a cobrança (vazio = o e-mail do cadastro da empresa).
BEGIN;
ALTER TABLE "cobrancas_frivo" ADD COLUMN IF NOT EXISTS "plano_nome" TEXT;
ALTER TABLE "cobrancas_frivo" ADD COLUMN IF NOT EXISTS "valor_cheio_centavos" INTEGER;
ALTER TABLE "cobrancas_frivo" ADD COLUMN IF NOT EXISTS "cartao_bandeira" VARCHAR(20);
ALTER TABLE "cobrancas_frivo" ADD COLUMN IF NOT EXISTS "cartao_final" VARCHAR(4);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "email_cobranca" TEXT;
COMMIT;
