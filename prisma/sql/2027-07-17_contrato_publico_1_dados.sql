-- Contrato com órgão público ou Sistema S, bloco 1: os dados do contrato no órgão, o fiscal, o gestor e os prazos.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e chaves guardadas por duplicate_object.
-- Nenhum dado gravado muda. As colunas nascem vazias (o prazo do ateste, desligado) = o Frivo segue como hoje. O contrato particular não vê nenhuma.
-- APLICAR ANTES do deploy: o código lê o contrato inteiro e espera estas colunas.

BEGIN;

-- vazio = segue o cliente (órgão público) e a origem (licitação); true = a pessoa ligou; false = a pessoa desligou
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "contrato_publico"  BOOLEAN;
-- O número do contrato e do processo no órgão: saem na fatura e na nota
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "numero_orgao"      TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "processo_orgao"    TEXT;
-- O valor global assinado. Vazio = a soma das cobranças da vigência, como hoje
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "valor_global"      DECIMAL(14,2);
-- O limite de acréscimo deste contrato, em %. Vazio = 25. Só avisa, nunca trava
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "limite_acrescimo"  DECIMAL(5,2);
-- O fiscal e o gestor são contatos do cliente
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "fiscal_contato_id" TEXT;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "gestor_contato_id" TEXT;
-- A data da proposta ou do orçamento: os 12 meses do reajuste contam dela. Vazio = o mês do início, como hoje
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "reajuste_data_base" DATE;
-- O prazo de pagamento conta da aprovação da fatura (o ateste). Desligado = a regra de vencimento de hoje
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "vencimento_do_ateste" BOOLEAN NOT NULL DEFAULT false;
-- A matrícula do servidor no órgão
ALTER TABLE "contatos_cliente" ADD COLUMN IF NOT EXISTS "matricula"  TEXT;

DO $$ BEGIN
  ALTER TABLE "contratos" ADD CONSTRAINT "contratos_fiscal_contato_id_fkey" FOREIGN KEY ("fiscal_contato_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "contratos" ADD CONSTRAINT "contratos_gestor_contato_id_fkey" FOREIGN KEY ("gestor_contato_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;

-- Conferência (só leitura): 10 linhas
-- SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns
--  WHERE (table_name = 'contratos' AND column_name IN ('contrato_publico','numero_orgao','processo_orgao','valor_global','limite_acrescimo','fiscal_contato_id','gestor_contato_id','reajuste_data_base','vencimento_do_ateste'))
--     OR (table_name = 'contatos_cliente' AND column_name = 'matricula') ORDER BY 1, 2;
