-- Boleto: a multa e os juros que cada empresa cobra.
--
--   "configuracoes"."boleto_multa_percentual": multa por atraso, em % do valor (padrão de fábrica 2).
--   "configuracoes"."boleto_juros_mes_percentual": juros ao mês, em % (padrão de fábrica 1).
--   Na emissão, só quem tem a permissão Financeiro › "Mudar multa e juros do boleto" usa outros valores.
--
-- NOT NULL com DEFAULT 2 e 1: as empresas que já existem ficam com 2% e 1% ao mês, exatamente o que o
-- sistema já mandava ao banco. Nenhum boleto emitido é alterado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): DUAS colunas novas.
BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "boleto_multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 2;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "boleto_juros_mes_percentual" DECIMAL(5,2) NOT NULL DEFAULT 1;

COMMIT;
