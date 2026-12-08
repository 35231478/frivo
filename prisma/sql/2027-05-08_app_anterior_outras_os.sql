-- App do técnico (P-08): "Atendimento anterior" também de outras OS da mesma unidade.
--
--   "configuracoes"."app_anterior_outras_os": por empresa. Ligada, quando a OS não tem atividade anterior própria, o
--   bloco "Atendimento anterior" do app mostra o último atendimento concluído na mesma unidade, em outra OS dos últimos
--   90 dias, com algum dos mesmos equipamentos (e o recado para a próxima equipe dele). Desligada, só a mesma OS, como
--   antes. NOT NULL com DEFAULT true: as empresas já cadastradas e as novas começam com a opção LIGADA.
--
-- É só uma opção de exibição: nenhuma OS, atividade, equipamento ou recado é criado, alterado ou apagado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
-- Nada existente é removido nem alterado; rodar de novo não religa o que a empresa desligou.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-08_app_anterior_outras_os.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_anterior_outras_os" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
