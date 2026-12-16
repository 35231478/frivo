-- Contratos (varredura operacional, proposta 5.4 aprovada: CT-03, CT-07, CT-08): os dias de aviso do fim da vigência.
--
--   "configuracoes"."contrato_aviso_dias": por empresa. Quantos dias antes do fim da vigência o contrato ativo aparece
--   como "vencendo" (lista de contratos, filtro Vencendo, painel inicial, Pendências e a faixa Renovar da ficha).
--   NOT NULL com DEFAULT 60: as empresas já cadastradas e as novas começam com 60 dias, o prazo do painel inicial.
--   (A lista usava 30 e o painel 60; o número agora é um só, o da empresa.)
--
-- É só uma configuração de aviso: nenhum contrato, previsão, cobrança ou comissão é criado, alterado ou apagado. A
-- renovação continua só pelo botão Renovar (nunca automática). As colunas de renovação automática e de alertas por
-- contrato (alerta_dias, renovacao_automatica, renovacao_meses, notificar_cliente_renovacao, notificar_cliente_dias,
-- alerta_email_cliente) ficam como estão: a tela e a gravação deixam de usá-las, sem apagar nada.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
-- Nada existente é removido nem alterado; rodar de novo não muda o que a empresa configurou.
--
-- Prévia (antes de rodar; só leitura): quantos contratos aparecem como vencendo com 30 dias (a lista de hoje) e com 60
-- (o painel de hoje e o padrão novo), por empresa.
--   SELECT c.empresa_id,
--          COUNT(*) FILTER (WHERE c.data_fim <= CURRENT_DATE + 30) AS vencendo_30,
--          COUNT(*) FILTER (WHERE c.data_fim <= CURRENT_DATE + 60) AS vencendo_60
--     FROM contratos c
--    WHERE c.status = 'ATIVO' AND c.data_fim >= CURRENT_DATE
--    GROUP BY c.empresa_id;
--
-- Conferência (depois de rodar; só leitura):
--   SELECT empresa_id, contrato_aviso_dias FROM configuracoes ORDER BY empresa_id;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-13_contrato_aviso_dias.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "contrato_aviso_dias" INTEGER NOT NULL DEFAULT 60;

COMMIT;
