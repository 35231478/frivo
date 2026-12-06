-- A17 MATERIAIS NO CONCLUIR (app do técnico). Três colunas NOVAS, todas aditivas:
--
--   "tipos_os"."materiais_ao_concluir"   TEXT, nula: o passo "Materiais" do Concluir no app — 'OBRIGATORIO', 'OPCIONAL'
--                                        ou 'NAO_USA' (texto validado no código: lib/tecnico/materiais-concluir.ts).
--                                        Nasce VAZIA em todas as linhas: vazio vale como 'OPCIONAL' (mostra o passo e não
--                                        trava), então rodar só este arquivo não trava a conclusão de ninguém. O padrão de
--                                        cada tipo que já existe vem do arquivo SEPARADO
--                                        2027-04-18_app_materiais_ao_concluir_preencher.sql (único UPDATE, só nas linhas vazias).
--   "atividades_os"."sem_material_por_id" TEXT, nula, e "sem_material_em" TIMESTAMP(3), nula: quem tocou "Não usei
--                                        material" e quando. Nascem vazias (ninguém marcou).
--   "atividade_materiais"."do_cliente"   BOOLEAN NOT NULL DEFAULT false: o material era do cliente (não baixa estoque
--                                        nem é cobrado à parte). As linhas que já existem ficam false (como eram).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhuma chave nova.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), e depois o de preenchimento:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-18_app_materiais_ao_concluir.sql
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-18_app_materiais_ao_concluir_preencher.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "materiais_ao_concluir" TEXT;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "sem_material_por_id" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "sem_material_em" TIMESTAMP(3);

ALTER TABLE "atividade_materiais" ADD COLUMN IF NOT EXISTS "do_cliente" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
