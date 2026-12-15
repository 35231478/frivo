-- CONTRATOS — ITENS DE SERVIÇO (sessão Contratos, 15/12): o contrato passa a ter a lista de itens da venda recorrente
-- (serviço do catálogo, quantidade, valor unitário) e um desconto em R$ ou %. O valor de cada cobrança é DERIVADO:
-- soma dos itens − desconto, gravado pelo servidor em "contratos"."valor_mensal" a cada salvar (lib/contratos/itens.ts),
-- para as previsões, a medição, o reajuste e a comissão seguirem lendo de onde sempre leram.
--
--   "contratos"."desconto_tipo"  ("TipoDesconto", opcional)  VALOR (R$) ou PERCENTUAL (%). Vazio = sem desconto.
--   "contratos"."desconto"       (DECIMAL(12,2), opcional)   o valor do desconto (R$ ou %).
--   "contrato_itens"             (tabela nova)               os itens do contrato: serviço (opcional), descrição,
--                                                            quantidade, valor unitário e ordem. Apagar o contrato
--                                                            leva os itens; apagar o serviço só limpa a referência.
--
-- CONTRATOS EXISTENTES: o valor atual vira UM item, sem perder nada. Para cada contrato com valor ("valor_mensal" > 0)
-- e ainda sem item, nasce um item com:
--   - o serviço da nota que o contrato já tinha ("contratos"."servico_id"), ou nenhum;
--   - a mesma descrição que a cobrança já levava: "Contrato <número> — mensalidade" (cobrança mensal) ou
--     "Contrato <número> — cobrança" (a cada N meses) — a nota e a medição saem com o mesmo texto de antes;
--   - quantidade 1 e valor unitário = o valor atual. Sem desconto: a soma é exatamente o valor de hoje.
-- O id do item é fixo por contrato ('cti_' || id do contrato): rodar de novo não duplica nada, e o contrato que já
-- tem item (o sistema gravou entre uma rodada e outra) não ganha outro. Nenhuma linha existente muda: "valor_mensal",
-- "servico_id" e as previsões ficam como estão.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS, as
-- chaves estrangeiras só se faltarem e o INSERT só do que falta. Nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-03_contrato_itens.sql

BEGIN;

ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "desconto_tipo" "TipoDesconto";
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "desconto" DECIMAL(12,2);

CREATE TABLE IF NOT EXISTS "contrato_itens" (
    "id" TEXT NOT NULL,
    "contrato_id" TEXT NOT NULL,
    "servico_id" TEXT,
    "descricao" TEXT NOT NULL,
    "quantidade" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "valor_unitario" DECIMAL(12,2) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "contrato_itens_contrato_id_idx" ON "contrato_itens"("contrato_id");
CREATE INDEX IF NOT EXISTS "contrato_itens_servico_id_idx" ON "contrato_itens"("servico_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contrato_itens_contrato_id_fkey' AND conrelid = '"contrato_itens"'::regclass) THEN
    ALTER TABLE "contrato_itens" ADD CONSTRAINT "contrato_itens_contrato_id_fkey"
      FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contrato_itens_servico_id_fkey' AND conrelid = '"contrato_itens"'::regclass) THEN
    ALTER TABLE "contrato_itens" ADD CONSTRAINT "contrato_itens_servico_id_fkey"
      FOREIGN KEY ("servico_id") REFERENCES "servicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- O valor atual de cada contrato vira um item único (só o contrato com valor e ainda sem item)
INSERT INTO "contrato_itens" ("id", "contrato_id", "servico_id", "descricao", "quantidade", "valor_unitario", "ordem")
SELECT
  'cti_' || c."id",
  c."id",
  c."servico_id",
  'Contrato ' || c."numero" || ' — ' ||
    CASE WHEN c."periodicidade" IN ('BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL') THEN 'cobrança' ELSE 'mensalidade' END,
  1,
  c."valor_mensal",
  0
FROM "contratos" c
WHERE c."valor_mensal" > 0
  AND NOT EXISTS (SELECT 1 FROM "contrato_itens" i WHERE i."contrato_id" = c."id")
ON CONFLICT ("id") DO NOTHING;

COMMIT;
