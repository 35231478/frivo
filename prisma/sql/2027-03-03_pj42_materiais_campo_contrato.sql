-- ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- PJ4.2 (item 17) — MATERIAL DE CAMPO NAS OS DE CONTRATO. Aditivo e idempotente: pode rodar mais de uma vez
-- sem mudar nada. Passo a passo: docs/pj42-material-campo-contrato.md.
--
--  - contratos.materiais_campo: como o material usado nas OS do contrato é cobrado —
--      JUNTO_FATURA = entra na fatura (medição) do mês do contrato, em linhas próprias, depois de conferido;
--      A_PARTE      = vira uma cobrança avulsa separada (a fatura dos materiais da OS), depois de conferido;
--      INCLUSO      = não se cobra.
--    NULA = o comportamento de antes (a regra da OS/empresa). Os contratos que já existem ficam NULOS:
--    nenhum UPDATE, nada muda para eles até alguém escolher a opção no contrato.
--  - contratos.materiais_campo_desde: quando o contrato passou a ter a opção. Só o material conferido daí em diante
--    segue a opção; o que já existia fica como sempre foi (nunca é cobrado duas vezes).
--  - medicao_itens.os_item_id: a linha da fatura que cobra um material de campo (o item da OS). É o que impede o
--    mesmo material de sair em duas faturas vivas. As linhas que já existem ficam NULAS.
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhum perfil de acesso é alterado.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE "MateriaisCampoContrato" AS ENUM ('JUNTO_FATURA', 'A_PARTE', 'INCLUSO');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "materiais_campo" "MateriaisCampoContrato";
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "materiais_campo_desde" TIMESTAMP(3);

ALTER TABLE "medicao_itens" ADD COLUMN IF NOT EXISTS "os_item_id" TEXT;
CREATE INDEX IF NOT EXISTS "medicao_itens_os_item_id_idx" ON "medicao_itens"("os_item_id");
DO $$ BEGIN
  ALTER TABLE "medicao_itens" ADD CONSTRAINT "medicao_itens_os_item_id_fkey"
    FOREIGN KEY ("os_item_id") REFERENCES "os_itens_orcamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
