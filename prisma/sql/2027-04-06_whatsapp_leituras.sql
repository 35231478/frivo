-- ATENDIMENTO WHATSAPP — Fase 1, PR 2 (tela de Atendimento e caixa de Solicitações): o lido/não lido de cada pessoa.
--
--   Tabela NOVA (nasce vazia):
--     "whatsapp_leituras"  até onde cada pessoa leu cada conversa ("lida_ate"); uma linha por (conversa, pessoa).
--                          Não lida = o cliente escreveu depois de "lida_ate". Sem linha = nunca leu.
--   Chaves estrangeiras só NA TABELA NOVA, apontando para empresas, whatsapp_conversas e usuarios.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e cada chave estrangeira só se
-- ainda não existe NESTA tabela. Nenhuma tabela existente muda, nenhum UPDATE, nenhum enum, nenhum perfil, nenhum dado da empresa.
-- Depende de "whatsapp_conversas" (prisma/sql/2027-04-05_whatsapp_atendimento.sql, já aplicado).
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-06_whatsapp_leituras.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "whatsapp_leituras" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conversa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "lida_ate" TIMESTAMP(3) NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_leituras_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "whatsapp_leituras_usuario_id_idx" ON "whatsapp_leituras"("usuario_id");
CREATE INDEX IF NOT EXISTS "whatsapp_leituras_empresa_id_idx" ON "whatsapp_leituras"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_leituras_conversa_id_usuario_id_key" ON "whatsapp_leituras"("conversa_id", "usuario_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_leituras_empresa_id_fkey' AND conrelid = to_regclass('whatsapp_leituras')) THEN
    ALTER TABLE "whatsapp_leituras" ADD CONSTRAINT "whatsapp_leituras_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_leituras_conversa_id_fkey' AND conrelid = to_regclass('whatsapp_leituras')) THEN
    ALTER TABLE "whatsapp_leituras" ADD CONSTRAINT "whatsapp_leituras_conversa_id_fkey" FOREIGN KEY ("conversa_id") REFERENCES "whatsapp_conversas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_leituras_usuario_id_fkey' AND conrelid = to_regclass('whatsapp_leituras')) THEN
    ALTER TABLE "whatsapp_leituras" ADD CONSTRAINT "whatsapp_leituras_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
