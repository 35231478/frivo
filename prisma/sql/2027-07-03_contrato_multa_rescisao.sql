-- D5 (Edione, 23/12): a multa de rescisão cadastrada no contrato. Ao Encerrar, o Frivo calcula e SUGERE o proporcional
-- dos dias do mês e, só se o contrato tiver esta multa, a multa; os valores são editáveis e só viram cobrança quando a
-- pessoa confirma. Nada é cobrado sozinho.
--
--   "contratos"."multa_rescisao_tipo" ("TipoDesconto", opcional)  PERCENTUAL = % sobre o que faltava da vigência (as
--                                                     cobranças que o Encerrar cancela); VALOR = valor fixo.
--   "contratos"."multa_rescisao"      (DECIMAL(12,2), opcional)  o percentual ou o valor.
--
-- CONTRATOS EXISTENTES: as duas colunas nascem vazias = sem multa (o Encerrar sugere só o proporcional, como a tela de
-- hoje não sugere nada). Nenhuma linha existente muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, DELETE ou INSERT.
-- Não usa `prisma migrate`.
--
-- Conferência (depois de rodar; só leitura):
--   SELECT column_name, data_type, is_nullable FROM information_schema.columns
--    WHERE table_name = 'contratos' AND column_name LIKE 'multa_rescisao%';
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-03_contrato_multa_rescisao.sql

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "multa_rescisao_tipo" "TipoDesconto";
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "multa_rescisao" DECIMAL(12,2);

COMMIT;
