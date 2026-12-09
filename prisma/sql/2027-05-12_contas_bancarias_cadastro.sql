-- Contas bancárias: o cadastro novo (banco da lista, saldo inicial, conta padrão) e a conta em que o boleto do Inter cai.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
--  1. "contas_bancarias", colunas novas, todas opcionais ou com padrão:
--     - "codigo_banco": código COMPE do banco (3 dígitos), escolhido na lista do Banco Central (o nome continua em "banco");
--     - "saldo_inicial" e "saldo_inicial_em": o saldo numa data (o saldo de hoje soma o que entrou desde então);
--     - "padrao": a conta que vem marcada nas cobranças novas (falso em todas; a empresa escolhe na tela).
--  2. "integracoes_inter"."conta_bancaria_id": a conta da empresa em que o boleto cai (única; sem a conta, a baixa
--     segue achando a conta do Inter como hoje). Chave estrangeira: excluir a conta limpa o vínculo.
-- Nenhuma linha existente muda. O vínculo das integrações que já existem e o código do banco das contas antigas
-- são outro arquivo (2027-05-12_contas_bancarias_cadastro_preencher.sql).

BEGIN;

ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "codigo_banco" VARCHAR(3);
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "saldo_inicial" DECIMAL(12,2);
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "saldo_inicial_em" DATE;
ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "padrao" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "integracoes_inter_conta_bancaria_id_key" ON "integracoes_inter"("conta_bancaria_id");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integracoes_inter_conta_bancaria_id_fkey' AND conrelid = '"integracoes_inter"'::regclass) THEN
    ALTER TABLE "integracoes_inter" ADD CONSTRAINT "integracoes_inter_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura):
-- SELECT count(*) FILTER (WHERE "padrao") AS padrao, count("codigo_banco") AS com_codigo, count(*) AS contas FROM "contas_bancarias";
-- SELECT count("conta_bancaria_id") AS com_conta, count(*) AS integracoes FROM "integracoes_inter";
