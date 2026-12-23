-- DATA DO ORÇAMENTO: PREENCHIMENTO nos registros que JÁ EXISTEM (dado existente: arquivo separado, só com o OK do Edione).
--
-- OPCIONAL: sem este arquivo o sistema funciona e usa a data da criação onde "data_orcamento" está vazia. Com ele, a lista
-- ordena os antigos e os novos exatamente pela mesma coluna.
--
-- Cada registro vazio recebe a data da venda ou, sem ela, o dia da criação (Brasília), a mesma data que a lista já mostra.
-- SÓ toca linhas com a coluna VAZIA: data escolhida nunca é trocada, e rodar de novo não muda nada. Nenhuma outra coluna
-- (nem "atualizado_em"), nenhuma outra tabela, nenhum DELETE.
--
-- Rodar DEPOIS de 2027-07-07_venda_data_natureza.sql. Para ver antes quantos vão mudar (só leitura):
--   SELECT count(*) FROM "orcamentos" WHERE "data_orcamento" IS NULL;
-- Aplicar:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-07_venda_data_natureza_preencher.sql

BEGIN;

UPDATE "orcamentos"
   SET "data_orcamento" = COALESCE("data_venda", ("criado_em" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date)
 WHERE "data_orcamento" IS NULL;

COMMIT;
