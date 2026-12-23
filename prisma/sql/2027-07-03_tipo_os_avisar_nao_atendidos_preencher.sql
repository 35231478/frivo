-- "AVISAR EQUIPAMENTOS NÃO ATENDIDOS": PREENCHIMENTO nos tipos de OS que JÁ EXISTEM (dado existente: arquivo separado).
--
-- Decisão do Edione (22/12 e 23/12): a pergunta "Concluir com menos equipamentos?" do app aparece só em preventiva,
-- PMOC e higienização. O cadastro não guarda a natureza dos tipos antigos: este arquivo marca cada um UMA vez, pelo
-- nome, e a partir daí vale o cadastro (Configurações › Tipos de OS). O sistema nunca olha o nome.
--   - nome com "preventiva", "PMOC", "higienização" ou "limpeza" (a limpeza química é a higienização), ou com o modelo
--     de relatório Higienização                                     → true  (Avisar)
--   - todos os outros (corretiva, instalação, vistoria, visita...)  → false (Não avisar)
--
-- SÓ toca linhas com a coluna VAZIA: o que a empresa já escolheu nunca é trocado, e rodar de novo não muda nada.
-- Nenhuma outra coluna, nenhuma outra tabela, nenhum DELETE.
--
-- Rodar DEPOIS de 2027-07-03_tipo_os_avisar_nao_atendidos.sql. Para ver antes o que cada tipo vai receber (só leitura):
--   SELECT "empresa_id", "nome", ("modelo_relatorio" = 'HIGIENIZACAO' OR "nome" ~* '(preventiv|pmoc|higieni[zs]|limpeza)') IS TRUE AS avisar
--     FROM "tipos_os" WHERE "avisar_nao_atendidos" IS NULL ORDER BY 1, 2;
-- Aplicar:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-03_tipo_os_avisar_nao_atendidos_preencher.sql

BEGIN;

UPDATE "tipos_os"
   SET "avisar_nao_atendidos" = ("modelo_relatorio" = 'HIGIENIZACAO' OR "nome" ~* '(preventiv|pmoc|higieni[zs]|limpeza)') IS TRUE
 WHERE "avisar_nao_atendidos" IS NULL;

COMMIT;
