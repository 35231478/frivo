-- Ficha da OS, parte 5 (etapa A conferir): a conferência antes de faturar, configurável por empresa.
--
--   "configuracoes"."conferencia_quais": quais OS concluídas passam pela conferência. 'TODAS' (padrão) = as
--   concluídas com algo a cobrar (itens, material do campo ou adicional a cobrar), mais as com destaque do A17;
--   'DESTAQUE' = só as com destaque, como era antes.
--   "configuracoes"."faturar_espera_conferencia": com a conferência ligada, Faturar e Gerar medição esperam a OS
--   ser conferida. Padrão: true.
--   "configuracoes"."conferencia_desde": no modo TODAS, só entram na fila as OS concluídas a partir desta hora.
--   O DEFAULT CURRENT_TIMESTAMP grava, nas empresas que já existem, a hora em que este SQL roda: a fila não nasce
--   cheia com as OS antigas. A tela grava a hora de novo quando a empresa liga a conferência ou passa para TODAS.
--
-- A chave de ligar continua a de sempre ("conferir_materiais", padrão ligada) e a tolerância também.
-- Nenhuma OS, medição ou conta é criada, alterada ou apagada.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): TRÊS colunas novas.
-- Nada existente é removido nem alterado; rodar de novo não muda o que a empresa escolheu nem a hora gravada.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-10_os_conferencia_etapa.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conferencia_quais" TEXT NOT NULL DEFAULT 'TODAS';
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_espera_conferencia" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conferencia_desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

COMMIT;
