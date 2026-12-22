-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FRIVO IA, FASE 3, ITENS 6 E 7 (22/12) — a conversa continua no orçamento
--
-- 1. orcamento_versoes: as versões do orçamento (o retrato das linhas e dos descontos). Toda aplicação de ajuste
--    guarda antes a versão anterior (é o desfazer); a pessoa também guarda e restaura versões.
-- 2. orcamento_ia_ajustes: os pedidos de ajuste feitos na conversa ("margem 30%", "versão sem elétrica"), com a
--    prévia calculada (antes e depois). Nada muda no orçamento até a pessoa aplicar.
--
-- O item 7 (margem que fecha por tipo de serviço e por cliente) não precisa de SQL: é calculado dos orçamentos
-- aprovados e recusados que já existem.
--
-- Aditivo e idempotente: duas tabelas novas, índices e chaves. Nenhum UPDATE, nenhum DELETE, nenhuma coluna
-- nova em tabela existente. Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-01_orcamento_ajustes_versoes.sql
--
-- Para desfazer:
--   DROP TABLE "orcamento_ia_ajustes"; DROP TABLE "orcamento_versoes";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "orcamento_versoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "orcamento_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "dados" JSONB NOT NULL,
    "total_geral" DECIMAL(12,2) NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_versoes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "orcamento_versoes_orcamento_id_numero_key" ON "orcamento_versoes"("orcamento_id", "numero");
CREATE INDEX IF NOT EXISTS "orcamento_versoes_empresa_id_idx" ON "orcamento_versoes"("empresa_id");

CREATE TABLE IF NOT EXISTS "orcamento_ia_ajustes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "orcamento_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "pedido" TEXT NOT NULL,
    "previa" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSTO',
    "versao_antes_id" TEXT,
    "aplicado_em" TIMESTAMP(3),
    "aplicado_por_id" TEXT,
    "orcamento_em_aplicado" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_ia_ajustes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "orcamento_ia_ajustes_orcamento_id_criado_em_idx" ON "orcamento_ia_ajustes"("orcamento_id", "criado_em");
CREATE INDEX IF NOT EXISTS "orcamento_ia_ajustes_empresa_id_idx" ON "orcamento_ia_ajustes"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_versoes_empresa_id_fkey' AND conrelid = '"orcamento_versoes"'::regclass) THEN
    ALTER TABLE "orcamento_versoes" ADD CONSTRAINT "orcamento_versoes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_versoes_orcamento_id_fkey' AND conrelid = '"orcamento_versoes"'::regclass) THEN
    ALTER TABLE "orcamento_versoes" ADD CONSTRAINT "orcamento_versoes_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_ajustes_empresa_id_fkey' AND conrelid = '"orcamento_ia_ajustes"'::regclass) THEN
    ALTER TABLE "orcamento_ia_ajustes" ADD CONSTRAINT "orcamento_ia_ajustes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_ajustes_orcamento_id_fkey' AND conrelid = '"orcamento_ia_ajustes"'::regclass) THEN
    ALTER TABLE "orcamento_ia_ajustes" ADD CONSTRAINT "orcamento_ia_ajustes_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
