-- ATENDIMENTO WHATSAPP — Fase 1, PR 4 (Conversa → OS): a Solicitação que nasce da conversa e o vínculo da conversa
-- com as OS e os orçamentos.
--
--   1) ENUM "OrigemOS": valor NOVO 'WHATSAPP' (a Solicitação aberta pela conversa, ao lado de PORTAL_CLIENTE).
--      Só acrescenta o valor no fim; nenhuma OS existente muda de origem.
--   2) Tabela NOVA (nasce vazia):
--     "whatsapp_vinculos"  cada OS ou orçamento ligado a uma conversa: aberto por ela (ABRIU / CRIOU) ou ligado depois
--                          (VINCULOU). Uma linha por (conversa, OS) e por (conversa, orçamento).
--   Chaves estrangeiras só NA TABELA NOVA, apontando para empresas, whatsapp_conversas, ordens_servico, orcamentos e
--   usuarios.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e cada
-- chave estrangeira só se ainda não existe NESTA tabela. Nenhuma tabela existente muda, nenhum UPDATE, nenhum dado.
-- Depende de "whatsapp_conversas" (prisma/sql/2027-04-05_whatsapp_atendimento.sql, já aplicado).
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-07_whatsapp_os.sql

BEGIN;

-- PostgreSQL 12+: acrescentar valor de enum dentro da transação é permitido (o valor só não é usado aqui)
ALTER TYPE "OrigemOS" ADD VALUE IF NOT EXISTS 'WHATSAPP';

CREATE TABLE IF NOT EXISTS "whatsapp_vinculos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conversa_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT,
    "orcamento_id" TEXT,
    "como" TEXT NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_vinculos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "whatsapp_vinculos_empresa_id_idx" ON "whatsapp_vinculos"("empresa_id");
CREATE INDEX IF NOT EXISTS "whatsapp_vinculos_ordem_servico_id_idx" ON "whatsapp_vinculos"("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "whatsapp_vinculos_orcamento_id_idx" ON "whatsapp_vinculos"("orcamento_id");
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_vinculos_conversa_id_ordem_servico_id_key" ON "whatsapp_vinculos"("conversa_id", "ordem_servico_id");
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_vinculos_conversa_id_orcamento_id_key" ON "whatsapp_vinculos"("conversa_id", "orcamento_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_vinculos_empresa_id_fkey' AND conrelid = to_regclass('whatsapp_vinculos')) THEN
    ALTER TABLE "whatsapp_vinculos" ADD CONSTRAINT "whatsapp_vinculos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_vinculos_conversa_id_fkey' AND conrelid = to_regclass('whatsapp_vinculos')) THEN
    ALTER TABLE "whatsapp_vinculos" ADD CONSTRAINT "whatsapp_vinculos_conversa_id_fkey" FOREIGN KEY ("conversa_id") REFERENCES "whatsapp_conversas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_vinculos_ordem_servico_id_fkey' AND conrelid = to_regclass('whatsapp_vinculos')) THEN
    ALTER TABLE "whatsapp_vinculos" ADD CONSTRAINT "whatsapp_vinculos_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_vinculos_orcamento_id_fkey' AND conrelid = to_regclass('whatsapp_vinculos')) THEN
    ALTER TABLE "whatsapp_vinculos" ADD CONSTRAINT "whatsapp_vinculos_orcamento_id_fkey" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_vinculos_criado_por_id_fkey' AND conrelid = to_regclass('whatsapp_vinculos')) THEN
    ALTER TABLE "whatsapp_vinculos" ADD CONSTRAINT "whatsapp_vinculos_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
