-- TELA INICIAL (anotações de 02/12): o que abre primeiro quando alguém entra no Frivo, configurável por empresa.
--
--   "configuracoes"."tela_inicial_escritorio": a tela do escritório (o sistema completo). Padrão 'calendario'.
--   "configuracoes"."tela_inicial_campo": a tela do app de campo (modo técnico). Padrão 'meu-dia'.
--   O catálogo das telas e a regra (preferência da pessoa → padrão da empresa → a tela de sempre, só o que a
--   pessoa pode ver) moram em lib/inicio/tela-inicial.ts. A escolha pessoal vai em "preferencias_usuario" (chave
--   'inicio'), tabela que já existe: nada a criar para ela.
--
-- ATENÇÃO (é o pedido): com o padrão 'calendario', TODA empresa que já existe passa a abrir no Calendário no
-- escritório assim que este SQL rodar (quem não tem permissão de calendário continua no Dashboard). O app de campo
-- continua abrindo em "Meu dia", como hoje. Para voltar ao Dashboard: Configurações › Conta › Tela inicial.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS, texto com padrão — toda linha
-- existente recebe o padrão pelo DEFAULT da coluna. Nenhuma tabela nova, nenhum enum, nenhum índice, nenhum UPDATE.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), DEPOIS de 2027-03-31_calendario_gaveta.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-03_tela_inicial.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "tela_inicial_escritorio" TEXT NOT NULL DEFAULT 'calendario';
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "tela_inicial_campo" TEXT NOT NULL DEFAULT 'meu-dia';

COMMIT;
