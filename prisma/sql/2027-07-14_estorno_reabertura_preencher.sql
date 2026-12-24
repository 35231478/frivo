-- FATURAS E COBRANÇAS PRESAS POR UM ESTORNO: ACERTO nos registros que JÁ EXISTEM (arquivo separado, só com o OK do Edione).
--
-- OPCIONAL: sem este arquivo o sistema funciona, e os estornos novos já voltam certos. Com ele, destravam os antigos:
--   1. a fatura sem nota paga e estornada parou em "Aprovada", sem o botão de emitir nem o de registrar a nota. Ela volta
--      a "Pronta para a nota"; se o cliente exige o pedido de compra e a fatura não tem o número, a "Aguardando pedido";
--   2. a cobrança dessa fatura volta a "Previsto", como era antes da baixa;
--   3. a mensalidade do contrato recebida e estornada ficou "A receber" sem fatura, e o Faturar o mês pula o contrato
--      naquele mês. Ela volta a "Previsto".
--
-- SÓ toca linhas com recebimento ESTORNADO (3) ou com a fatura em "Aprovada" e sem nota (1 e 2), sem nada recebido e sem
-- boleto. Rodar de novo não muda nada. Nenhum valor, nenhuma data, nenhum DELETE.
--
-- Rodar DEPOIS de publicar o PR da 36ª volta (antes dele, um estorno novo prende de novo). Para ver antes quantos vão
-- mudar (só leitura):
--   SELECT count(*) FROM "medicoes" WHERE "status" = 'APROVADA' AND "nf_numero" IS NULL;
--   SELECT count(*) FROM "contas_receber" c WHERE c."status" IN ('A_RECEBER', 'ATRASADO') AND c."contrato_id" IS NOT NULL
--      AND c."ref_ano" IS NOT NULL AND c."ref_mes" IS NOT NULL AND c."medicao_id" IS NULL AND c."valor_recebido" = 0
--      AND EXISTS (SELECT 1 FROM "conta_receber_recebimentos" r WHERE r."conta_receber_id" = c."id" AND r."estornado_em" IS NOT NULL);
-- Aplicar:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-14_estorno_reabertura_preencher.sql

BEGIN;

-- 2 antes de 1: a cobrança se acha pela fatura ainda em "Aprovada" (direto ou pelo lançamento da parcela)
UPDATE "contas_receber" c
   SET "status" = 'PREVISTO'
 WHERE c."status" IN ('A_RECEBER', 'ATRASADO')
   AND c."valor_recebido" = 0
   AND c."excluida_em" IS NULL
   AND c."boleto_url" IS NULL AND c."boleto_id" IS NULL AND c."boleto_status" IS NULL
   AND EXISTS (
     SELECT 1 FROM "medicoes" m
      WHERE m."status" = 'APROVADA' AND m."nf_numero" IS NULL
        AND (m."id" = c."medicao_id"
          OR m."id" = (SELECT l."medicao_id" FROM "contas_receber" l WHERE l."id" = c."lancamento_id")));

UPDATE "medicoes" m
   SET "status" = CASE
         WHEN m."avulsa" OR m."pc_numero" IS NOT NULL OR NOT cl."exige_pc_antes_nf" THEN 'PC_RECEBIDO'::"StatusMedicaoFin"
         ELSE 'AGUARDANDO_PC'::"StatusMedicaoFin" END
  FROM "clientes" cl
 WHERE cl."id" = m."cliente_id"
   AND m."status" = 'APROVADA'
   AND m."nf_numero" IS NULL;

UPDATE "contas_receber" c
   SET "status" = 'PREVISTO'
 WHERE c."status" IN ('A_RECEBER', 'ATRASADO')
   AND c."contrato_id" IS NOT NULL AND c."ref_ano" IS NOT NULL AND c."ref_mes" IS NOT NULL
   AND c."medicao_id" IS NULL
   AND c."valor_recebido" = 0
   AND c."excluida_em" IS NULL
   AND c."boleto_url" IS NULL AND c."boleto_id" IS NULL AND c."boleto_status" IS NULL
   AND EXISTS (SELECT 1 FROM "conta_receber_recebimentos" r WHERE r."conta_receber_id" = c."id" AND r."estornado_em" IS NOT NULL);

COMMIT;
