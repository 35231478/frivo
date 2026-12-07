-- A19 NO ESCRITÓRIO (segunda rodada, item 8): "Em andamento" ao vivo. Uma coluna NOVA, aditiva:
--
--   "configuracoes"."os_andamento_ao_vivo"  BOOLEAN NOT NULL DEFAULT true: a OS com atividade correndo mostra
--                                           "Em andamento" com o ponto vivo e o tempo desde o início ("há 1h12")
--                                           na lista de OS, na OS, no painel e no mapa (o mesmo estado do app).
--
-- Nenhum dado de OS, atividade ou pausa muda: o tempo é calculado na hora, do início que o app já grava
-- ("atividades_os"."iniciada_em"). As empresas que já existem recebem o PADRÃO DE FÁBRICA (ligado) pelo próprio DEFAULT
-- da coluna, sem UPDATE; cada uma desliga em Configurações › Preferências › Ordens de serviço.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum, nenhuma
-- chave nova. Não usa `prisma migrate`.
--
-- Conferência antes (só leitura; a coluna ainda não existe, então sai "false"):
--   SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'configuracoes' AND column_name = 'os_andamento_ao_vivo') AS cfg_tem_coluna;
--
-- Conferência depois (só leitura; todas as empresas com o padrão ligado):
--   SELECT "os_andamento_ao_vivo", COUNT(*) FROM "configuracoes" GROUP BY 1;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-28_andamento_ao_vivo_a19.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "os_andamento_ao_vivo" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
