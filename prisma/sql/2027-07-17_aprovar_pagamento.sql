-- APROVAR PAGAMENTO (OK do Edione, 24/12/2026): a empresa pode exigir aprovação antes de pagar uma conta.
--
--   "configuracoes"."pagar_exige_aprovacao"   a exigência, por empresa. Nasce desligada para todas: nada muda para
--                                             ninguém até alguém ligar em Configurações.
--   "contas_pagar"."aprovacao"                APROVADA ou RECUSADA. Vazio = ainda sem decisão: com a exigência ligada, a
--                                             conta aparece como Aguardando aprovação; desligada, não aparece nada.
--   "contas_pagar"."aprovacao_em"             quando foi decidida.
--   "contas_pagar"."aprovacao_por_id"         quem decidiu. Se o usuário for excluído, fica vazio (o histórico continua).
--   "contas_pagar"."aprovacao_motivo"         o motivo da recusa.
--   "contas_pagar"."aprovacao_base"           o que foi aprovado (valor, quem recebe e dados de pagamento, resumidos num
--                                             código). Se algum deles mudar, a aprovação deixa de valer e a conta volta
--                                             para Aguardando.
--
-- O histórico (aprovou, recusou, voltou para aprovação) usa a tabela que já existe, "conta_pagar_eventos".
-- A permissão "Aprovar pagamento" não precisa de SQL: nenhum perfil ganha; o dono liga em Perfis de acesso.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e regras guardadas por conname.
-- Nenhum INSERT, UPDATE ou DELETE: nenhuma conta existente é alterada. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-17_aprovar_pagamento.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pagar_exige_aprovacao" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "aprovacao" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "aprovacao_em" TIMESTAMP(3);
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "aprovacao_por_id" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "aprovacao_motivo" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "aprovacao_base" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_aprovacao_check' AND conrelid = '"contas_pagar"'::regclass) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_aprovacao_check"
      CHECK ("aprovacao" IS NULL OR "aprovacao" IN ('APROVADA', 'RECUSADA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_aprovacao_por_id_fkey' AND conrelid = '"contas_pagar"'::regclass) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_aprovacao_por_id_fkey"
      FOREIGN KEY ("aprovacao_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
