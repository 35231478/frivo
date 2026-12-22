-- COBRANÇA C2 (régua de cobrança por e-mail). A empresa liga em Configurações › Régua de cobrança os lembretes
-- automáticos da parcela a receber: antes e depois do vencimento (padrão D-3, D0, D+3 e D+7), com limite de lembretes
-- por parcela. Entram:
--
--   "configuracoes"."regua_cobranca_ativa"       (BOOLEAN, padrão false)            a régua da empresa: DESLIGADA até
--                                                                                    a empresa ligar.
--   "configuracoes"."regua_cobranca_dias"        (INTEGER[], padrão {-3,0,3,7})     os dias em relação ao vencimento.
--   "configuracoes"."regua_cobranca_max_envios"  (INTEGER, padrão 4)                o limite de lembretes por parcela.
--   "clientes"."regua_cobranca_ativa"            (BOOLEAN, padrão true)             o cliente entra na régua (desligável
--                                                                                    por cliente).
--   tabela "cobranca_lembretes"                                                     cada lembrete (parcela, canal, etapa),
--                                                                                    com a chave única que impede repetir.
--
-- Nada é enviado por causa deste SQL: a régua nasce desligada em todas as empresas. Nenhum dado é copiado nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e as
-- chaves estrangeiras protegidas. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-27_regua_cobranca.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_cobranca_ativa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_cobranca_dias" INTEGER[] DEFAULT ARRAY[-3, 0, 3, 7]::INTEGER[];
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regua_cobranca_max_envios" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "regua_cobranca_ativa" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "cobranca_lembretes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_receber_id" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "etapa" INTEGER NOT NULL,
    "chave" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "para" TEXT,
    "erro" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "cobranca_lembretes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cobranca_lembretes_chave_key" ON "cobranca_lembretes"("chave");
CREATE INDEX IF NOT EXISTS "cobranca_lembretes_conta_receber_id_canal_idx" ON "cobranca_lembretes"("conta_receber_id", "canal");
CREATE INDEX IF NOT EXISTS "cobranca_lembretes_empresa_id_criado_em_idx" ON "cobranca_lembretes"("empresa_id", "criado_em");
DO $$ BEGIN
  ALTER TABLE "cobranca_lembretes" ADD CONSTRAINT "cobranca_lembretes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "cobranca_lembretes" ADD CONSTRAINT "cobranca_lembretes_conta_receber_id_fkey" FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
