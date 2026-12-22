-- COBRANÇA C3 (régua de cobrança por WhatsApp). A régua do C2 passa a poder mandar também por WhatsApp, com os modelos
-- aprovados na Meta que a empresa já cadastra em Configurações › WhatsApp. Entram:
--
--   "configuracoes"."regua_whatsapp_ativo"             (BOOLEAN, padrão false)  a régua também por WhatsApp: DESLIGADA
--                                                                               até a empresa ligar.
--   "configuracoes"."regua_whatsapp_modelo_antes_id"   (TEXT, vazio)            o modelo até o vencimento (D-x, D0).
--   "configuracoes"."regua_whatsapp_modelo_atraso_id"  (TEXT, vazio)            o modelo do atraso (D+x).
--
-- Os lembretes por WhatsApp ficam na tabela "cobranca_lembretes" do C2 (canal WHATSAPP): nenhuma tabela nova.
-- Nada é enviado por causa deste SQL: o WhatsApp da régua nasce desligado em todas as empresas. Nenhum dado é copiado
-- nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum INSERT, UPDATE ou DELETE.
-- Depende do SQL do C2 (2027-06-27_regua_cobranca.sql), que já foi aplicado.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-28_regua_whatsapp.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_whatsapp_ativo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_whatsapp_modelo_antes_id" TEXT;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_whatsapp_modelo_atraso_id" TEXT;

COMMIT;
