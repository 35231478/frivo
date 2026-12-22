-- VENDA AVULSA PARCELADA (22/12, como no Conta Azul). O formulário do orçamento passa a ter "Tipo de venda" (avulsa ou
-- recorrente) e, na venda avulsa, a "Condição de pagamento" (à vista ou em N parcelas mensais). Entra:
--
--   "orcamentos"."parcelas"   (INTEGER, vazio)   em quantas parcelas a cobrança sai na aprovação (2 a 48).
--                                                Vazio = à vista: uma conta só, exatamente como hoje.
--
--   "orcamentos"."dia_vencimento_contrato" (INTEGER, vazio)   venda recorrente: "vencer sempre no dia" (1 a 31; 31 =
--                                                último dia do mês). Vazio = vence no dia da geração, exatamente como hoje.
--
-- E o dia da geração da venda recorrente passa a aceitar 29, 30 e o último dia do mês (31) na proposta e no contrato.
-- Isso é só validação do formulário e da API: as colunas "dia_faturamento" já são INTEGER sem CHECK, nada muda nelas.
--
-- Nenhum orçamento existente muda: a coluna nasce vazia em todos (à vista), e a aprovação deles continua gerando uma
-- conta só. Nenhum dado é copiado nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e um CHECK criado só se faltar.
-- Nenhum INSERT, UPDATE ou DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_orcamento_parcelas.sql

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "parcelas" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_parcelas_faixa') THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_parcelas_faixa" CHECK ("parcelas" IS NULL OR ("parcelas" BETWEEN 2 AND 48));
  END IF;
END $$;

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "dia_vencimento_contrato" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_dia_vencimento_contrato_faixa') THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_dia_vencimento_contrato_faixa"
      CHECK ("dia_vencimento_contrato" IS NULL OR ("dia_vencimento_contrato" BETWEEN 1 AND 31));
  END IF;
END $$;

-- Conferir (só leitura): a coluna existe e está vazia em todos os orçamentos de antes
-- SELECT count(*) FILTER (WHERE parcelas IS NOT NULL) AS com_parcelas,
--        count(*) FILTER (WHERE dia_vencimento_contrato IS NOT NULL) AS com_vencimento, count(*) AS total FROM "orcamentos";
