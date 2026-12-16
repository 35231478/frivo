-- Lista de responsáveis técnicos da empresa (Configurações › Dados da empresa).
--
--   "tecnicos"."formacao": o título ou a formação que sai com o nome do responsável técnico ("Engenheiro mecânico",
--   "Técnico em refrigeração"). Opcional, sem valor padrão.
--
-- Não precisa copiar dado nenhum: os responsáveis técnicos já são os colaboradores marcados como RT
-- ("tecnicos"."tipo" = 'RESPONSAVEL_TECNICO') e o principal é o "empresas"."responsavel_tecnico_id" de hoje, então o
-- responsável atual já aparece na lista como o principal. O conselho e o número do registro ficam juntos na coluna
-- "crea" que já existe ("CREA SP-506", "CFT 123"); o registro antigo, só com o número, continua saindo como CREA.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
-- Nada existente é removido nem alterado.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-09_responsaveis_tecnicos.sql

BEGIN;

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "formacao" TEXT;

COMMIT;
