-- QA-24 / QA-31: quem abriu o chamado e por onde.
--
-- O que faz: duas colunas novas em "ordens_servico", as duas aceitam vazio:
--   "canal_abertura"   (TEXT): "QR_CODE" (página pública do QR) ou "PORTAL" (portal do cliente). Vazio = aberta pela
--                      equipe, ou chamado anterior a esta coluna (a tela trata o chamado antigo como portal, como hoje);
--   "solicitante_nome" (TEXT): o nome de quem pediu (o contato logado, ou o nome digitado na página do QR).
-- O sistema grava as duas ao abrir o chamado. A OS mostra "Aberta por Ana (QR Code)" e a etiqueta "Chamado pelo QR".
--
-- Aditivo: só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE. Rodar de novo não muda nada.
-- O preenchimento dos chamados antigos fica no arquivo separado 2027-05-08_os_canal_abertura_antigos.sql (opcional).
--
-- Conferência DEPOIS:
--   SELECT column_name, data_type, is_nullable FROM information_schema.columns
--    WHERE table_name = 'ordens_servico' AND column_name IN ('canal_abertura', 'solicitante_nome');   -- text | YES (2 linhas)
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-08_os_canal_abertura.sql

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "canal_abertura" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "solicitante_nome" TEXT;
