-- CHAT-2 (PR A): "Meu encarregado" — a conversa do técnico com o líder da equipe dele. Prepara também os setores (PR B).
--
--   1. "os_comentarios"."canal" (coluna nova, TEXT NOT NULL DEFAULT 'PRINCIPAL'): a conversa da mensagem. As linhas que
--      já existem ficam 'PRINCIPAL' pelo padrão da coluna (a conversa de hoje) — sem UPDATE.
--   2. "os_comentarios"."setor_id" (coluna nova, opcional): o setor da mensagem (canal SETOR, no PR B). Nula em todas.
--   3. Índice ("empresa_id", "canal", "setor_id", "criado_em"): as listas e contadores por canal sem varrer a empresa.
--   4. "conversa_leituras_canal" (tabela nova): até quando cada pessoa leu uma conversa de canal (a principal continua em
--      "conversas_leituras"). "setor_id" vazio ('') fora do canal SETOR, para a chave primária valer sem nulos.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas colunas, um índice e uma
-- tabela novos, nos nomes que o Prisma gera. Nada existente é removido nem alterado; nenhum perfil de acesso muda.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-04_chat_2a_encarregado.sql

BEGIN;

ALTER TABLE "os_comentarios" ADD COLUMN IF NOT EXISTS "canal" TEXT NOT NULL DEFAULT 'PRINCIPAL';
ALTER TABLE "os_comentarios" ADD COLUMN IF NOT EXISTS "setor_id" TEXT;

CREATE INDEX IF NOT EXISTS "os_comentarios_empresa_id_canal_setor_id_criado_em_idx"
  ON "os_comentarios" ("empresa_id", "canal", "setor_id", "criado_em");

CREATE TABLE IF NOT EXISTS "conversa_leituras_canal" (
  "usuario_id" TEXT NOT NULL,
  "conversa_usuario_id" TEXT NOT NULL,
  "canal" TEXT NOT NULL,
  "setor_id" TEXT NOT NULL DEFAULT '',
  "lido_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "conversa_leituras_canal_pkey" PRIMARY KEY ("usuario_id", "conversa_usuario_id", "canal", "setor_id")
);

CREATE INDEX IF NOT EXISTS "conversa_leituras_canal_conversa_usuario_id_canal_idx"
  ON "conversa_leituras_canal" ("conversa_usuario_id", "canal");

COMMIT;
