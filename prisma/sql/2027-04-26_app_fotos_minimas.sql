-- ITEM 16 (2ª rodada do app do técnico): FOTOS MÍNIMAS POR EQUIPAMENTO. Duas colunas NOVAS em "tipos_os" (configuração
-- de cada empresa, por tipo de OS), as duas aditivas:
--
--   "tipos_os"."fotos_antes_minimo"   INTEGER NOT NULL DEFAULT 1: quantas fotos de ANTES cada equipamento atendido
--                                     precisa no app do técnico. 0 = não pede.
--   "tipos_os"."fotos_depois_minimo"  INTEGER NOT NULL DEFAULT 1: idem, fotos de DEPOIS.
--
-- Abaixo do mínimo, o equipamento não conta como "concluído" no contador do app, e o Próximo e o Concluir avisam com a
-- lista das salas sem foto. "Concluir mesmo assim" é de quem tem a permissão OS › Concluir sem as fotos mínimas (o
-- administrador sempre; o perfil Supervisor novo nasce com ela; o perfil gravado antes NÃO a ganha: nenhum UPDATE em
-- perfis, o dono liga em Configurações › Perfis de acesso). Quem pulou fica no histórico da OS.
--
-- As linhas que já existem recebem o PADRÃO DE FÁBRICA (1 e 1) pelo próprio DEFAULT da coluna, sem UPDATE: é o que o
-- item pede para todas as empresas, e cada uma zera ou aumenta por tipo de OS. Nada já gravado muda: a OS já concluída
-- não é reavaliada (a regra vale quando o técnico trabalha no app daqui para a frente), nenhuma foto, atividade ou
-- histórico é tocado. A vistoria (tipo com as abas "Fotos e Checklist") não tem antes e depois: a regra não vale nela.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum, nenhuma
-- chave nova. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-26_app_fotos_minimas.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "fotos_antes_minimo" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "fotos_depois_minimo" INTEGER NOT NULL DEFAULT 1;

COMMIT;
