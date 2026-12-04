-- ATENDIMENTO WHATSAPP — Fase 1, PR 5 (alarmes, resposta automática, modelos e Embedded Signup): os MODELOS de mensagem.
--
--   Tabela NOVA (nasce vazia):
--     "whatsapp_modelos"  os modelos (templates) que a empresa cadastra como foram aprovados na Meta: nome, idioma,
--                         categoria e o corpo com {{1}}, {{2}}… Um por (conta, nome, idioma).
--   Chaves estrangeiras só NA TABELA NOVA, apontando para empresas, whatsapp_contas e usuarios.
--
--   Os alarmes e a resposta automática NÃO têm SQL: ficam na coluna "config" (JSON) de "whatsapp_contas", que veio
--   pronta no PR 1 (nasce '{}' = os padrões). O Embedded Signup também não: usa as colunas que já existem.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e cada chave estrangeira só se
-- ainda não existe NESTA tabela. Nenhuma tabela existente muda, nenhum UPDATE, nenhum dado.
-- Depende de "whatsapp_contas" (prisma/sql/2027-04-05_whatsapp_atendimento.sql, já aplicado).
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-08_whatsapp_modelos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "whatsapp_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "idioma" TEXT NOT NULL DEFAULT 'pt_BR',
    "categoria" TEXT NOT NULL DEFAULT 'UTILITY',
    "corpo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_modelos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "whatsapp_modelos_empresa_id_idx" ON "whatsapp_modelos"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_modelos_conta_id_nome_idioma_key" ON "whatsapp_modelos"("conta_id", "nome", "idioma");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_modelos_empresa_id_fkey' AND conrelid = to_regclass('whatsapp_modelos')) THEN
    ALTER TABLE "whatsapp_modelos" ADD CONSTRAINT "whatsapp_modelos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_modelos_conta_id_fkey' AND conrelid = to_regclass('whatsapp_modelos')) THEN
    ALTER TABLE "whatsapp_modelos" ADD CONSTRAINT "whatsapp_modelos_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "whatsapp_contas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_modelos_criado_por_id_fkey' AND conrelid = to_regclass('whatsapp_modelos')) THEN
    ALTER TABLE "whatsapp_modelos" ADD CONSTRAINT "whatsapp_modelos_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
