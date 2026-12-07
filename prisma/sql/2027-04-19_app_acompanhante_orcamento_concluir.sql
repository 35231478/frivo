-- ITEM 4 (2ª rodada do app do técnico): ACOMPANHANTE E ORÇAMENTO AUTOMÁTICOS NO CONCLUIR. Duas colunas NOVAS em
-- "tipos_os" (configuração de cada empresa em Cadastros › Tipos de OS, grupo "App do técnico"), as duas aditivas:
--
--   "tipos_os"."acompanhante_ao_concluir"  TEXT NOT NULL DEFAULT 'SUGERIDO': "Acompanhado por" no Concluir do app —
--                                          'SUGERIDO' (já vem com quem acompanhou a última visita na unidade, senão o
--                                          contato do cliente; o técnico confirma num toque), 'EM_BRANCO' (vem vazio) ou
--                                          'NAO_USA' (não aparece). Texto validado no código (lib/tecnico/acompanhante.ts).
--   "tipos_os"."orcamento_pela_situacao"   BOOLEAN NOT NULL DEFAULT true: no Concluir do app, "Precisa de orçamento" já
--                                          vem marcado quando algum equipamento ficou em Atenção ou Parado (o técnico
--                                          pode desmarcar). false = vem desmarcado, como antes.
--
-- As linhas que já existem recebem o PADRÃO DE FÁBRICA pelo próprio DEFAULT da coluna ('SUGERIDO' e true): é o que o
-- item pede para todas as empresas, e cada uma desliga por tipo de OS. Nada já gravado muda: as colunas
-- atividades_os.acompanhante_nome/funcao e precisa_orcamento continuam como estão (a sugestão só aparece na tela do
-- app e só é gravada com o toque do técnico).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhuma chave nova.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-19_app_acompanhante_orcamento_concluir.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "acompanhante_ao_concluir" TEXT NOT NULL DEFAULT 'SUGERIDO';
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "orcamento_pela_situacao" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
