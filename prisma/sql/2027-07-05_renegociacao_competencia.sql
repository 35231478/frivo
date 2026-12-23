-- Renegociação: a competência passa a ser a data da renegociação (decisão de 23/12/2026, como no Conta Azul).
-- Só aditivo e idempotente: uma coluna nova, vazia. Aplicar ANTES de publicar o código que a usa.
--
-- "competencia_renegociacao" fica na conta ORIGINAL. Preenchida: o saldo renegociado conta nesse dia na Competência, na
-- DRE e na margem. Vazia: conta na competência original. As renegociações que já existem ficam com a coluna vazia e não
-- mudam de mês. Também fica vazia quando o mês da cobrança original já estava fechado (pacote enviado ao contador).

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "competencia_renegociacao" DATE;

-- Conferência (a coluna existe e nenhuma renegociação antiga mudou): "com_data" deve ser 0 logo depois de aplicar.
-- SELECT count(*) AS renegociadas, count("competencia_renegociacao") AS com_data FROM "contas_receber" WHERE "status" = 'RENEGOCIADO';
