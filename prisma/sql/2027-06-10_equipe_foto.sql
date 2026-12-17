-- Foto da equipe (anotação do Edione, Operacional 1, lista de OS: "foto do colaborador ou da equipe no lugar das
-- iniciais"). O colaborador já tinha foto; a equipe só tinha a cor.
--
--   "equipes"."foto": a imagem enviada no cadastro da equipe (data URL, como a foto do colaborador). Vazio = sem foto,
--   e a lista de OS continua mostrando a bolinha da cor da equipe.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova, vazia.
-- Nenhuma linha existente muda.
--
-- Conferência (depois de rodar; só leitura):
--   SELECT count(*) AS equipes, count("foto") AS com_foto FROM "equipes";
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-10_equipe_foto.sql

BEGIN;

ALTER TABLE "equipes" ADD COLUMN IF NOT EXISTS "foto" TEXT;

COMMIT;
