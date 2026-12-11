-- FINANCEIRO › HISTÓRICO (docs/financeiro/paridade-demais-telas.md, Parte 5): a página que mostra quem fez o quê no
-- financeiro, como a do Conta Azul. Ela lê os registros que já existem (receitas e eventos delas, recebimentos,
-- despesas, pagamentos, conciliações, transferências). Faltava, só do lado da despesa, o "quem" e a edição:
--
--   "contas_pagar"."criado_por_id"            (TEXT, opcional)  quem adicionou a despesa. Nulo = o Frivo criou sozinho.
--   "pagamentos_conta_pagar"."usuario_id"     (TEXT, opcional)  quem informou o pagamento. Nulo = o Frivo.
--   "conta_pagar_eventos"                     (tabela nova)     a linha do tempo da despesa, com o mesmo desenho de
--                                                               "conta_receber_eventos": EDITADA e CANCELADA.
--
-- As despesas e os pagamentos que já existem ficam com as colunas vazias (o Histórico mostra "Frivo"); nenhum dado é
-- copiado de outra tabela. Chaves estrangeiras para usuarios (ON DELETE SET NULL), contas_pagar e empresas (CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE ... IF NOT EXISTS e as chaves estrangeiras
-- só se ainda não existem. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-26_historico_financeiro.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "criado_por_id" TEXT;
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "usuario_id" TEXT;

CREATE TABLE IF NOT EXISTS "conta_pagar_eventos" (
  "id"             TEXT         NOT NULL,
  "empresa_id"     TEXT         NOT NULL,
  "conta_pagar_id" TEXT         NOT NULL,
  "tipo"           TEXT         NOT NULL,
  "detalhe"        TEXT,
  "usuario_id"     TEXT,
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conta_pagar_eventos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "conta_pagar_eventos_conta_pagar_id_criado_em_idx" ON "conta_pagar_eventos" ("conta_pagar_id", "criado_em");
CREATE INDEX IF NOT EXISTS "conta_pagar_eventos_empresa_id_criado_em_idx" ON "conta_pagar_eventos" ("empresa_id", "criado_em");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_criado_por_id_fkey' AND conrelid = to_regclass('contas_pagar')) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pagamentos_conta_pagar_usuario_id_fkey' AND conrelid = to_regclass('pagamentos_conta_pagar')) THEN
    ALTER TABLE "pagamentos_conta_pagar" ADD CONSTRAINT "pagamentos_conta_pagar_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conta_pagar_eventos_empresa_id_fkey' AND conrelid = to_regclass('conta_pagar_eventos')) THEN
    ALTER TABLE "conta_pagar_eventos" ADD CONSTRAINT "conta_pagar_eventos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conta_pagar_eventos_conta_pagar_id_fkey' AND conrelid = to_regclass('conta_pagar_eventos')) THEN
    ALTER TABLE "conta_pagar_eventos" ADD CONSTRAINT "conta_pagar_eventos_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conta_pagar_eventos_usuario_id_fkey' AND conrelid = to_regclass('conta_pagar_eventos')) THEN
    ALTER TABLE "conta_pagar_eventos" ADD CONSTRAINT "conta_pagar_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
