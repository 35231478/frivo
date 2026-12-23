-- Configurar DRE e Configurar Visão de caixa (diferenças do Conta Azul, linhas 138 a 140)
-- Aditivo e idempotente: cria a tabela dre_configuracoes (vazia). Nenhum dado existente muda.
-- Sem registro na tabela, a DRE e a Visão de caixa seguem como hoje (as linhas do sistema, a linha gravada em cada categoria e os grupos de dre_grupos).
-- Rodar ANTES do merge, no banco de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-06_dre_configuracoes.sql
BEGIN;

CREATE TABLE IF NOT EXISTS "dre_configuracoes" (
  "id"                TEXT         NOT NULL,
  "empresa_id"        TEXT         NOT NULL,
  "base"              VARCHAR(20)  NOT NULL,
  "config"            JSONB        NOT NULL,
  "atualizado_por_id" TEXT,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dre_configuracoes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "dre_configuracoes_empresa_id_base_key" ON "dre_configuracoes"("empresa_id", "base");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dre_configuracoes_empresa_id_fkey' AND conrelid = '"dre_configuracoes"'::regclass) THEN
    ALTER TABLE "dre_configuracoes" ADD CONSTRAINT "dre_configuracoes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
