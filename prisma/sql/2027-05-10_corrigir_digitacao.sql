-- Correção da digitação (anotação do Edione, 08/12): o sistema corrige maiúsculas e minúsculas ao sair do campo.
--
--   "configuracoes"."corrigir_digitacao": por empresa. Ligada, nome, cidade e endereço digitados TODO em maiúsculas
--   ou TODO em minúsculas viram escrita padrão (nomes com iniciais maiúsculas, siglas preservadas); texto misto fica
--   como foi digitado. Desligada, esses campos só perdem os espaços sobrando. NOT NULL com DEFAULT true: as empresas já
--   cadastradas e as novas começam com a correção LIGADA (é o comportamento de hoje).
--
-- Só vale para o que for digitado daqui em diante: nenhum cadastro já gravado é alterado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
-- Nada existente é removido nem alterado; rodar de novo não religa o que a empresa desligou.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-10_corrigir_digitacao.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "corrigir_digitacao" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
