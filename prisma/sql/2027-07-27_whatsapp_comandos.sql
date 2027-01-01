-- COMANDO PELO WHATSAPP (Frivo IA): a pessoa da equipe manda o pedido pelo número da empresa e confirma na conversa.
--
--   tabela "whatsapp_numeros"    o celular de cada usuário, ligado por ele em Meu perfil (uma linha por usuário):
--     "telefone"          o número como a Meta manda; vazio até a pessoa enviar o código daquele celular
--     "codigo_hash"       o código pedido na tela (só o hash) e "codigo_expira_em" (10 minutos)
--     "confirmado_em"     quando o celular foi ligado: o consentimento da pessoa
--   tabela "whatsapp_comandos"   uma linha por mensagem de um celular ligado. Fica fora do Atendimento:
--     "wamid"             o id da mensagem na Meta; único por conta: o reenvio não grava de novo
--     "proposta"          o cartão preparado (o mesmo do chat), à espera do Confirmar
--     "feito"             o que o Confirmar gravou (o texto e o link do registro)
--     "situacao"          RECEBIDO, PROCESSANDO, RESPONDIDO, AGUARDANDO, CONFIRMANDO, CONFIRMADO, CANCELADO,
--                         SUBSTITUIDO, VENCIDO, FALHOU
--
-- Nasce DESLIGADO: sem a chave em Configurações › WhatsApp, nenhuma das duas é lida nem gravada.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS. Nenhum INSERT, UPDATE ou
-- DELETE; nenhum dado existente é lido ou alterado.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-27_whatsapp_comandos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "whatsapp_numeros" (
  "id"               TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "usuario_id"       TEXT         NOT NULL,
  "telefone"         TEXT,
  "codigo_hash"      TEXT,
  "codigo_expira_em" TIMESTAMP(3),
  "confirmado_em"    TIMESTAMP(3),
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "whatsapp_numeros_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "whatsapp_numeros_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "whatsapp_numeros_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_numeros_usuario_id_key" ON "whatsapp_numeros" ("usuario_id");
-- O mesmo celular não manda por duas pessoas da mesma empresa
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_numeros_empresa_id_telefone_key" ON "whatsapp_numeros" ("empresa_id", "telefone");

CREATE TABLE IF NOT EXISTS "whatsapp_comandos" (
  "id"             TEXT         NOT NULL,
  "empresa_id"     TEXT         NOT NULL,
  "conta_id"       TEXT         NOT NULL,
  "usuario_id"     TEXT         NOT NULL,
  "telefone"       TEXT         NOT NULL,
  "wamid"          TEXT         NOT NULL,
  "tipo"           TEXT         NOT NULL,
  "texto"          TEXT,
  "botao_id"       TEXT,
  "situacao"       TEXT         NOT NULL DEFAULT 'RECEBIDO',
  "proposta"       JSONB,
  "feito"          JSONB,
  "resposta"       TEXT,
  "resposta_wamid" TEXT,
  "erro"           TEXT,
  "enviada_em"     TIMESTAMP(3) NOT NULL,
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "whatsapp_comandos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "whatsapp_comandos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "whatsapp_comandos_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "whatsapp_contas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "whatsapp_comandos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_comandos_conta_id_wamid_key" ON "whatsapp_comandos" ("conta_id", "wamid");
CREATE INDEX IF NOT EXISTS "whatsapp_comandos_empresa_id_usuario_id_criado_em_idx" ON "whatsapp_comandos" ("empresa_id", "usuario_id", "criado_em");

COMMIT;
