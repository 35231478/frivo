-- PORTAL – RODADA 2 (B+C): tipo do problema configurável e urgência com critério no chamado do portal.
--
--   "tipos_problema" (tabela existente) ganha três colunas NOVAS, todas opcionais ou com padrão:
--     - "tipo_os_id": o tipo de OS que o tipo de problema sugere no aceite (FK, ON DELETE SET NULL);
--     - "urgencia_sugerida": NORMAL, URGENTE ou CRITICO (vazio = sem sugestão);
--     - "ordem": a ordem na lista do portal (0 = pelo nome).
--     As linhas que já existem ficam como estão (sem sugestão, ordem 0).
--   "motivos_urgencia" (tabela NOVA, nasce vazia): os motivos que o cliente marca ao escolher Urgente ou Crítico.
--     Os padrões nascem pelo sistema, na 1ª leitura de cada empresa (não por este script).
--   "ordens_servico" (tabela existente) ganha três colunas NOVAS e opcionais, preenchidas só nos chamados abertos
--     DEPOIS do deploy: "tipo_problema_id" (FK, ON DELETE SET NULL), "urgencia_cliente" e "motivo_urgencia_cliente".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE TABLE / CREATE INDEX IF NOT EXISTS e as
-- chaves estrangeiras só se ainda não existem. Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhum perfil.
-- A lista padrão de climatização NÃO é gravada aqui: a empresa sem nenhum tipo recebe a lista na 1ª leitura, e a
-- empresa que já tem tipos (ex.: 3 cadastrados) completa pelo botão "Completar com a lista padrão" em
-- Configurações › Portal, quando quiser.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-06_portal_chamado_urgencia.sql

BEGIN;

ALTER TABLE "tipos_problema" ADD COLUMN IF NOT EXISTS "tipo_os_id" TEXT;
ALTER TABLE "tipos_problema" ADD COLUMN IF NOT EXISTS "urgencia_sugerida" TEXT;
ALTER TABLE "tipos_problema" ADD COLUMN IF NOT EXISTS "ordem" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "tipos_problema_tipo_os_id_idx" ON "tipos_problema"("tipo_os_id");

CREATE TABLE IF NOT EXISTS "motivos_urgencia" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "nivel" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "motivos_urgencia_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "motivos_urgencia_empresa_id_nivel_nome_key" ON "motivos_urgencia"("empresa_id", "nivel", "nome");

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "tipo_problema_id" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "urgencia_cliente" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "motivo_urgencia_cliente" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tipos_problema_tipo_os_id_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "tipos_problema" ADD CONSTRAINT "tipos_problema_tipo_os_id_fkey"
      FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'motivos_urgencia_empresa_id_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "motivos_urgencia" ADD CONSTRAINT "motivos_urgencia_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ordens_servico_tipo_problema_id_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tipo_problema_id_fkey"
      FOREIGN KEY ("tipo_problema_id") REFERENCES "tipos_problema"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
