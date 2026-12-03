-- QR CODES — inativar com motivo e CANCELAR etiqueta (anotações de 02/12).
--
--   "qrcodes": quem/quando/por quê da INATIVAÇÃO (reversível) e do CANCELAMENTO (irreversível: etiqueta perdida ou
--   danificada). Cancelar deixa a etiqueta inativa, solta o equipamento (equipamento_id = null, para ele receber uma
--   etiqueta nova) e guarda QUAL equipamento ela tinha no dia (id e nome, SEM FK: é histórico). Etiqueta cancelada
--   nunca mais é lida (página pública, chamado, app do técnico), vinculada nem reativada.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, todas anuláveis e sem padrão —
-- toda linha existente fica com NULL (não cancelada; inativação sem motivo registrado, como sempre foi). Nenhuma
-- tabela nova, nenhum enum, nenhum índice, nenhuma FK, nenhum UPDATE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), DEPOIS de 2027-03-31_calendario_gaveta.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-01_qrcodes_cancelar.sql

BEGIN;

ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "inativado_em" TIMESTAMP(3);
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "inativado_por_id" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "inativado_por_nome" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "inativacao_motivo" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelado_em" TIMESTAMP(3);
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelado_por_id" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelado_por_nome" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelamento_motivo" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelado_equipamento_id" TEXT;
ALTER TABLE "qrcodes" ADD COLUMN IF NOT EXISTS "cancelado_equipamento_nome" TEXT;

COMMIT;
