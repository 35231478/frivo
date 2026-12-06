-- A1: câmera guiada com antes e depois automático (app do técnico).
--
--   "atividade_equipamentos" (tabela existente) ganha UMA coluna nova, vazia:
--     - "limpeza_iniciada_em": o horário do toque "Iniciar limpeza" no equipamento (o do aparelho; o primeiro vale).
--       Dali em diante a câmera do equipamento manda as fotos para DEPOIS. Vazia = não tocado. Os vínculos que já
--       existem ficam vazios: a câmera continua decidindo pelas fotos que o equipamento já tem.
--
--   O resto do A1 NÃO precisa de banco:
--     - a escolha do modo fica na coluna que já existe "tipos_os"."etapas_equipamento" (TEXTO validado no código,
--       lib/os/perfil-tipo-os.ts): 'ANTES_DEPOIS' (o padrão, agora automático), 'ANTES_DEPOIS_ABAS' (em abas, como
--       antes) e 'FOTOS' (vistoria). Nenhum tipo é alterado aqui;
--     - mover a foto entre Antes e Depois grava no "momento" que já existe em "fotos_atendimento".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE, nenhum
-- enum, nenhum dado. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-18_app_camera_antes_depois.sql

BEGIN;

ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "limpeza_iniciada_em" TIMESTAMP(3);

COMMIT;
