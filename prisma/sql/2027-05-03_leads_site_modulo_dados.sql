-- QA-06 "LEADS DO SITE" VIRA MÓDULO DA EMPRESA (nasce desligado): LIGA o módulo nas empresas que JÁ RECEBEM leads do
-- site, para a lista e o aviso no sino continuarem como hoje para elas. Dado existente: arquivo separado. NÃO APLICAR
-- sem aprovação. Nenhuma coluna nova (a tabela "empresa_modulos" já existe).
--
-- Sem este arquivo, a lista "Leads do site" some do menu de TODAS as empresas até alguém ligar o módulo em
-- Configurações › Módulos (os leads continuam chegando e ficam nos Orçamentos; nada se perde).
--
-- Quem recebe: a empresa com pelo menos um cliente de origem SITE (é o que a calculadora grava). Não tem empresa
-- escrita aqui: vale para qualquer instalação.
--
-- SÓ INSERE onde não há linha do módulo: quem já ligou ou desligou "leadsSite" de propósito não é tocado, e rodar de
-- novo não muda nada. Nenhum UPDATE, nenhum DELETE, nenhuma outra tabela.
--
-- Conferência ANTES (quais empresas vão receber o módulo ligado):
--   SELECT e.id, e.nome, count(*) AS clientes_do_site
--     FROM clientes c JOIN empresas e ON e.id = c.empresa_id
--    WHERE c.origem = 'SITE' GROUP BY e.id, e.nome;
--
-- Conferência DEPOIS:
--   SELECT empresa_id, ativo FROM empresa_modulos WHERE modulo = 'leadsSite';
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-03_leads_site_modulo_dados.sql

BEGIN;

INSERT INTO "empresa_modulos" ("id", "empresa_id", "modulo", "ativo", "criado_em", "atualizado_em")
SELECT 'leadsSite-' || c."empresa_id", c."empresa_id", 'leadsSite', true, now(), now()
  FROM "clientes" AS c
 WHERE c."origem" = 'SITE'
 GROUP BY c."empresa_id"
ON CONFLICT ("empresa_id", "modulo") DO NOTHING;

COMMIT;
