-- BOLETO DO INTER: pedido anotado antes de chamar o banco (docs/financeiro/boleto-inter-correcao.md, pontos 1, 2 e 5).
--
--   "contas_receber" (colunas novas, vazias em todas as contas que já existem)
--      "boleto_pedido_situacao"   em que pé está o pedido ao banco; vazio = nenhum pedido em andamento
--      "boleto_pedido_em"         quando o banco foi chamado pela primeira vez neste pedido
--      "boleto_pedido_ate"        quem está com o pedido na mão, até quando
--      "boleto_pedido_proxima"    quando a rotina olha de novo
--      "boleto_pedido_dados"      os dados enviados ao banco (a repetição manda os mesmos)
--      "boleto_pedido_aviso"      a resposta do banco ou os códigos encontrados
--   "integracoes_inter" (colunas novas; as três chaves nascem DESLIGADAS)
--      "boleto_confirmar"         ponto 1
--      "boleto_nova_tentativa"    ponto 2 (só vale com o ponto 1 ligado)
--      "boleto_fila"              ponto 5 (só vale com o ponto 1 ligado)
--      "chamadas_desde", "chamadas"   as chamadas ao banco no minuto em curso
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS.
-- Nenhum INSERT, UPDATE ou DELETE. Nenhuma chave é ligada aqui. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-12_boleto_inter_confirmar.sql

BEGIN;

ALTER TABLE "contas_receber"
    ADD COLUMN IF NOT EXISTS "boleto_pedido_situacao" VARCHAR(20),
    ADD COLUMN IF NOT EXISTS "boleto_pedido_em" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "boleto_pedido_ate" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "boleto_pedido_proxima" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "boleto_pedido_dados" JSONB,
    ADD COLUMN IF NOT EXISTS "boleto_pedido_aviso" TEXT;

ALTER TABLE "integracoes_inter"
    ADD COLUMN IF NOT EXISTS "boleto_confirmar" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "boleto_nova_tentativa" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "boleto_fila" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "chamadas_desde" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "chamadas" INTEGER NOT NULL DEFAULT 0;

COMMIT;
