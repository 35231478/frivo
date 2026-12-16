-- AGENDADO, P7 (docs/contas-pagar/proposta.md, Parte 3; pergunta 5): o pagamento já foi agendado no banco, mas ainda
-- não saiu. Entra pelo lote ("Marcar como agendado" / "Desmarcar como agendado") e pelo menu da linha.
--
--   "contas_pagar"."agendado_em"     (TIMESTAMP, opcional)  quando foi marcada como agendada. Nulo = não agendada.
--   "contas_pagar"."agendado_por_id" (TEXT, opcional)       quem marcou (usuarios.id; se o usuário for apagado, fica nulo).
--
-- A situação na lista mostra "Agendado" enquanto a conta não for paga. Não mexe em saldo, status nem nos cards.
-- As contas que já existem ficam com as duas colunas vazias (nenhuma agendada). Chave estrangeira só na coluna nova
-- "agendado_por_id".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS e a chave estrangeira só se ainda não
-- existe. Nenhum INSERT, nenhum UPDATE, nenhum DELETE: nenhuma conta muda.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-25_contas_pagar_agendado.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "agendado_em" TIMESTAMP(3);
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "agendado_por_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_agendado_por_id_fkey' AND conrelid = to_regclass('contas_pagar')) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_agendado_por_id_fkey" FOREIGN KEY ("agendado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
