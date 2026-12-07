-- SEGUNDA RODADA DO APP, item 5: chegada pelo GPS ("Chegou a <unidade>? Registrar chegada").
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, com padrão:
--     - "app_raio_chegada_m": o raio, em metros, em que o app do colaborador pergunta "Chegou a <unidade>?"
--       (Equipes > App do colaborador). Padrão de fábrica 150; 0 = sem a pergunta. Só vale com
--       "app_rastrear_localizacao" ligado (que continua DESLIGADO por padrão): com ele desligado, nada de GPS.
--       As empresas que já existem ficam com 150, e o rastreamento delas continua como está.
--
--   "unidades" (tabela existente) ganha QUATRO colunas novas, vazias:
--     - "posicao_origem": de onde veio a posição (latitude/longitude) da unidade. Vazia = do cadastro (escritório);
--       'CHEGADA_APP' = a primeira chegada confirmada pelo app a uma unidade que estava sem posição;
--     - "posicao_registrada_em", "posicao_registrada_por_id" (o usuário que tocou "Cheguei") e
--       "posicao_precisao_m" (a precisão do GPS na leitura): quem, quando e com que precisão.
--     As unidades que já existem ficam com as quatro vazias (a posição que elas têm é a do cadastro) e a
--     latitude/longitude delas NÃO é tocada.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE,
-- nenhum enum, nenhuma chave estrangeira, nenhum dado. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-21_app_chegada_gps.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_raio_chegada_m" INTEGER NOT NULL DEFAULT 150;

ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_origem" TEXT;
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_registrada_em" TIMESTAMP(3);
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_registrada_por_id" TEXT;
ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_precisao_m" DOUBLE PRECISION;

COMMIT;
