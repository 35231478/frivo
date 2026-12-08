-- AVISO DO "CHEGUEI" QUE NÃO SAIU, NA OS E NAS PENDÊNCIAS (pedido da sessão App, 08/12).
--
--   "atividade_avisos"."aviso_ciente_em"      TIMESTAMP(3) NULL. Quando alguém do escritório marcou "Ciente" no aviso
--                                             da OS (o cliente não foi avisado da chegada do técnico).
--   "atividade_avisos"."aviso_ciente_por_id"  TEXT NULL. Quem marcou (id do usuário; sem chave estrangeira, como
--                                             "usuario_id" da mesma tabela).
--
-- Vazio = o aviso ainda aparece na OS e no painel de Pendências, se a causa pede ação (lib/os/aviso-chegada):
-- cliente sem e-mail para avisos de OS, e-mail da empresa não configurado, falha no envio.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum.
-- Não usa `prisma migrate`.
--
-- ATENÇÃO: com as colunas vazias, os "Cheguei" que JÁ não avisaram o cliente (de qualquer data) aparecem nas OS e
-- nas Pendências assim que o código entrar. Para começar só com os novos, há o arquivo separado
-- 2027-05-04_aviso_chegada_ciente_antigos.sql (UPDATE; não roda junto; só se decidido).
--
-- Conferência ANTES (as colunas ainda não existem: dá 0):
--   SELECT count(*) FROM information_schema.columns WHERE table_name = 'atividade_avisos' AND column_name IN ('aviso_ciente_em', 'aviso_ciente_por_id');
--
-- Conferência DEPOIS (2 colunas; nenhuma linha marcada):
--   SELECT count(*) FROM information_schema.columns WHERE table_name = 'atividade_avisos' AND column_name IN ('aviso_ciente_em', 'aviso_ciente_por_id');
--   SELECT count(*) FROM atividade_avisos WHERE aviso_ciente_em IS NOT NULL;
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-04_aviso_chegada_ciente.sql

ALTER TABLE "atividade_avisos" ADD COLUMN IF NOT EXISTS "aviso_ciente_em" TIMESTAMP(3);
ALTER TABLE "atividade_avisos" ADD COLUMN IF NOT EXISTS "aviso_ciente_por_id" TEXT;
