-- LIMITE DE DESCONTO NO ORÇAMENTO (OK do Edione, 24/12/2026): cada perfil de acesso pode ter um limite; acima dele, o
-- orçamento espera a aprovação de quem gerencia.
--
--   "perfis_acesso"."limite_desconto"         o limite, em % (0 a 100). Vazio = sem limite. Todos os perfis que já existem
--                                              ficam vazios: nada muda até o dono preencher.
--   "orcamentos"."desconto_aprovacao"         AGUARDANDO, APROVADO ou RECUSADO. Vazio = nunca precisou de aprovação. Os
--                                              orçamentos que já existem ficam vazios.
--   "orcamentos"."desconto_pedido_pct"        o desconto que está em análise, em % da soma dos itens a preço de tabela.
--   "orcamentos"."desconto_aprovado_pct"      até quanto foi aprovado: uma edição que não passa disso não pede de novo.
--   "orcamentos"."desconto_pedido_por_id"     quem salvou acima do limite (não aprova o próprio, a não ser o Administrador).
--   "orcamentos"."desconto_pedido_em"         quando.
--   "orcamentos"."desconto_decidido_por_id"   quem aprovou ou recusou.
--   "orcamentos"."desconto_decidido_em"       quando.
--   "orcamentos"."desconto_motivo"            o motivo da recusa.
--
-- O histórico usa "orcamento_eventos" e o aviso do sino usa "push_envios", que já existem.
-- A permissão "Aprovar desconto" não precisa de SQL: nenhum perfil que já existe ganha; o dono liga em Perfis de acesso.
-- Se o usuário for excluído, "pedido por" e "decidido por" ficam vazios (o histórico continua).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, índice e regras guardadas por conname.
-- Nenhum INSERT, UPDATE ou DELETE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-18_limite_desconto.sql

BEGIN;

ALTER TABLE "perfis_acesso" ADD COLUMN IF NOT EXISTS "limite_desconto" DECIMAL(5,2);

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_aprovacao" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_pedido_pct" DECIMAL(7,4);
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_aprovado_pct" DECIMAL(7,4);
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_pedido_por_id" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_pedido_em" TIMESTAMP(3);
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_decidido_por_id" TEXT;
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_decidido_em" TIMESTAMP(3);
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "desconto_motivo" TEXT;

CREATE INDEX IF NOT EXISTS "orcamentos_empresa_id_desconto_aprovacao_idx" ON "orcamentos" ("empresa_id", "desconto_aprovacao");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'perfis_acesso_limite_desconto_check' AND conrelid = '"perfis_acesso"'::regclass) THEN
    ALTER TABLE "perfis_acesso" ADD CONSTRAINT "perfis_acesso_limite_desconto_check"
      CHECK ("limite_desconto" IS NULL OR ("limite_desconto" >= 0 AND "limite_desconto" <= 100));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_desconto_aprovacao_check' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_desconto_aprovacao_check"
      CHECK ("desconto_aprovacao" IS NULL OR "desconto_aprovacao" IN ('AGUARDANDO', 'APROVADO', 'RECUSADO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_desconto_pedido_por_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_desconto_pedido_por_id_fkey"
      FOREIGN KEY ("desconto_pedido_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_desconto_decidido_por_id_fkey' AND conrelid = '"orcamentos"'::regclass) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_desconto_decidido_por_id_fkey"
      FOREIGN KEY ("desconto_decidido_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
