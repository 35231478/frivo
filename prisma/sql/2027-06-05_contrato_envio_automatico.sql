-- CONTRATOS PR2b — ENVIO AUTOMÁTICO COMO NO CA (sessão Contratos, 15/12): duas opções novas do "Envio automático".
--
--   "contratos"."nfse_so_quando_pago" (BOOLEAN, padrão false)  com "Emitir a NFS-e sozinha" ligado: a nota só sai
--                                       quando a cobrança é paga (a cobrança é liberada já na aprovação da medição).
--                                       false = como sempre foi (a nota sai assim que a medição é aprovada).
--   "contratos"."email_detalhes_dia"  (INTEGER, opcional)  dia do mês (1 a 31) em que a rotina diária manda ao cliente,
--                                       por e-mail, os detalhes da cobrança em aberto do contrato. Vazio = não manda.
--
-- CONTRATOS EXISTENTES: false e vazio, que é exatamente o comportamento de hoje. Nenhuma linha existente muda.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, DELETE ou INSERT.
--
-- Não usa `prisma migrate`.

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "nfse_so_quando_pago" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "email_detalhes_dia" INTEGER;

COMMIT;
