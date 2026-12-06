-- A17 MATERIAIS NO CONCLUIR — PREENCHIMENTO do padrão nos tipos de OS que JÁ EXISTEM (dado existente: arquivo separado).
--
-- Rodar DEPOIS de 2027-04-18_app_materiais_ao_concluir.sql (que cria a coluna). Para cada tipo de OS de TODAS as
-- empresas com "materiais_ao_concluir" VAZIO:
--   - com a aba Materiais no app ("aba_materiais" = true)  → 'OBRIGATORIO' (o técnico confirma o material ou toca
--     "Não usei material" para concluir);
--   - sem a aba ("aba_materiais" = false, ex.: vistoria)   → 'NAO_USA' (o passo não aparece).
-- É o mesmo padrão que o código grava num tipo NOVO (lib/tecnico/materiais-concluir.ts › materiaisAoConcluirPadrao).
--
-- SÓ toca linhas com a coluna VAZIA: o que a empresa já escolheu (inclusive OPCIONAL) nunca é trocado, e rodar de novo
-- não muda nada. Nenhuma outra coluna, nenhuma outra tabela, nenhum DELETE.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-18_app_materiais_ao_concluir_preencher.sql

BEGIN;

UPDATE "tipos_os"
   SET "materiais_ao_concluir" = CASE WHEN "aba_materiais" THEN 'OBRIGATORIO' ELSE 'NAO_USA' END
 WHERE "materiais_ao_concluir" IS NULL;

COMMIT;
