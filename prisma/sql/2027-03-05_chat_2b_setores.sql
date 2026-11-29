-- CHAT-2 (PR B): os SETORES da conversa (Financeiro, RH…) e a transferência entre conversas.
--
--   1. "conversa_setores" (tabela nova): cada setor da empresa — nome, imagem pequena, ativo e ordem. Nunca se apaga:
--      inativo, a conversa fica só para leitura.
--   2. "conversa_setor_atendentes" (tabela nova): quem atende cada setor.
--   3. "conversa_transferencias" (tabela nova): a conversa de um técnico passada de um canal para outro — de onde, para
--      onde, quem passou, o motivo e quando. As mensagens antigas ficam onde estão.
--   4. "os_comentarios"."setor_id" (coluna do PR A, nula em todas) ganha a chave estrangeira para "conversa_setores".
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): três tabelas, índices e chaves
-- estrangeiras novos, nos nomes que o Prisma gera (cada chave só se ainda não existe NAQUELA tabela). Nada existente é removido nem alterado; nenhum perfil de acesso muda.
-- Depende do SQL 2027-03-04_chat_2a_encarregado.sql (a coluna "setor_id").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-05_chat_2b_setores.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "conversa_setores" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "imagem" TEXT,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "ordem" INTEGER NOT NULL DEFAULT 0,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "conversa_setores_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "conversa_setores_empresa_id_ativo_ordem_idx" ON "conversa_setores" ("empresa_id", "ativo", "ordem");

CREATE TABLE IF NOT EXISTS "conversa_setor_atendentes" (
  "setor_id" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  CONSTRAINT "conversa_setor_atendentes_pkey" PRIMARY KEY ("setor_id", "usuario_id")
);
CREATE INDEX IF NOT EXISTS "conversa_setor_atendentes_usuario_id_idx" ON "conversa_setor_atendentes" ("usuario_id");

CREATE TABLE IF NOT EXISTS "conversa_transferencias" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "conversa_usuario_id" TEXT NOT NULL,
  "de_canal" TEXT NOT NULL,
  "de_setor_id" TEXT,
  "para_canal" TEXT NOT NULL,
  "para_setor_id" TEXT,
  "por_usuario_id" TEXT NOT NULL,
  "por_nome" TEXT NOT NULL,
  "motivo" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conversa_transferencias_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "conversa_transferencias_empresa_id_conversa_usuario_id_cria_idx"
  ON "conversa_transferencias" ("empresa_id", "conversa_usuario_id", "criado_em");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentarios_setor_id_fkey' AND conrelid = '"os_comentarios"'::regclass) THEN
    ALTER TABLE "os_comentarios" ADD CONSTRAINT "os_comentarios_setor_id_fkey"
      FOREIGN KEY ("setor_id") REFERENCES "conversa_setores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversa_setores_empresa_id_fkey' AND conrelid = '"conversa_setores"'::regclass) THEN
    ALTER TABLE "conversa_setores" ADD CONSTRAINT "conversa_setores_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversa_setor_atendentes_setor_id_fkey' AND conrelid = '"conversa_setor_atendentes"'::regclass) THEN
    ALTER TABLE "conversa_setor_atendentes" ADD CONSTRAINT "conversa_setor_atendentes_setor_id_fkey"
      FOREIGN KEY ("setor_id") REFERENCES "conversa_setores" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversa_setor_atendentes_usuario_id_fkey' AND conrelid = '"conversa_setor_atendentes"'::regclass) THEN
    ALTER TABLE "conversa_setor_atendentes" ADD CONSTRAINT "conversa_setor_atendentes_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversa_transferencias_empresa_id_fkey' AND conrelid = '"conversa_transferencias"'::regclass) THEN
    ALTER TABLE "conversa_transferencias" ADD CONSTRAINT "conversa_transferencias_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
