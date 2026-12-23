-- Volume e tempo: índices das buscas que liam a tabela inteira (docs/volume-e-tempo.md).
--
--   1. "pagamentos_conta_pagar" pela conta: os pagamentos de cada conta a pagar (detalhe, lista, extrato, planilha).
--   2. "medicao_itens" pela fatura, pela OS e pelo orçamento: os itens da fatura e a conferência de "já faturado".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só índices, nos nomes que o Prisma gera. Nenhuma tabela, coluna ou
-- dado muda, e o sistema funciona igual sem eles (só mais devagar): pode rodar antes ou depois do merge.
-- A criação bloqueia a gravação nas duas tabelas enquanto roda (menos de 1 segundo com 30 mil linhas).
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_indices_volume.sql

CREATE INDEX IF NOT EXISTS "pagamentos_conta_pagar_conta_pagar_id_idx" ON "pagamentos_conta_pagar" ("conta_pagar_id");
CREATE INDEX IF NOT EXISTS "medicao_itens_medicao_id_idx" ON "medicao_itens" ("medicao_id");
CREATE INDEX IF NOT EXISTS "medicao_itens_ordem_servico_id_idx" ON "medicao_itens" ("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "medicao_itens_orcamento_id_idx" ON "medicao_itens" ("orcamento_id");
