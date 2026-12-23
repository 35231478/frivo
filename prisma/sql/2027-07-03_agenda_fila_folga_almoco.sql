-- D-20, ajuste (Edione, 22/12): a fila das visitas geradas pelo cronograma respeita o almoço e não marca dois locais
-- distantes colados.
--
--   "configuracoes"."agenda_folga_min": minutos entre duas visitas em locais diferentes quando falta a coordenada de um
--   deles (com as duas, conta o deslocamento estimado). Padrão 30.
--   "configuracoes"."agenda_almoco_inicio" e "agenda_almoco_fim": o almoço de quem não tem intervalo na jornada
--   (Equipes › Colaborador). Padrão 12:00 às 13:00; os dois vazios = sem almoço padrão.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): três colunas com valor padrão.
-- Nenhum UPDATE: as visitas já marcadas ficam como estão.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-03_agenda_fila_folga_almoco.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "agenda_folga_min" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "agenda_almoco_inicio" TEXT DEFAULT '12:00';
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "agenda_almoco_fim" TEXT DEFAULT '13:00';

COMMIT;
