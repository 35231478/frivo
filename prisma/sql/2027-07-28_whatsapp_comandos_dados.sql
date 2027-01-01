-- Comando pelo WhatsApp, entrega 3: serviço já feito com fotos (docs/frivo-ia/comando-pelo-whatsapp.md).
-- Só acrescenta uma coluna, e pode rodar de novo. Precisa de prisma/sql/2027-07-27_whatsapp_comandos.sql antes.
-- `dados`: a foto recebida (o id dela na Meta) ou o relato do serviço já feito, até virar OS.
BEGIN;
ALTER TABLE "whatsapp_comandos" ADD COLUMN IF NOT EXISTS "dados" JSONB;
COMMIT;
