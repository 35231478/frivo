-- Responsáveis técnicos (anotação do Edione, 16/12: "mais campos para vários responsáveis técnicos"): o RNP e a UF do
-- registro, ao lado do e-mail (que o colaborador já tinha) na lista de Configurações › Dados da empresa.
--
--   "tecnicos"."rnp": o Registro Nacional Profissional do Confea, só os 10 dígitos. Vazio = não informado.
--   "tecnicos"."registro_uf": a UF do conselho em que o registro foi feito ("SP"). Vazio = não informada.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): DUAS colunas novas, vazias.
-- Nenhuma linha existente muda; o registro (coluna "crea") continua como está.
--
-- Conferência (depois de rodar; só leitura):
--   SELECT count(*) AS colaboradores, count("rnp") AS com_rnp, count("registro_uf") AS com_uf FROM "tecnicos";
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-09_rt_rnp_uf.sql

BEGIN;

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "rnp" TEXT;
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "registro_uf" TEXT;

COMMIT;
