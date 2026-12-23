-- LGPD: encerramento de conta com prazo para reativar (docs/encerramento-conta.md).
-- SÓ ADITIVO: duas tabelas novas. Não muda nem apaga nenhum dado existente.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- Aplicar ANTES do deploy do PR do encerramento de conta.
BEGIN;

CREATE TABLE IF NOT EXISTS "empresa_encerramentos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'EM_ANDAMENTO',
    "solicitado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solicitado_por_id" TEXT,
    "solicitado_por_nome" TEXT NOT NULL,
    "prazo_dias" INTEGER NOT NULL,
    "reativar_ate" DATE NOT NULL,
    "avisos" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "cancelado_em" TIMESTAMP(3),
    "cancelado_por_id" TEXT,
    "cancelado_por_nome" TEXT,
    "listado_em" TIMESTAMP(3),
    "lista" JSONB,
    CONSTRAINT "empresa_encerramentos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "empresa_encerramentos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "empresa_encerramentos_empresa_id_situacao_idx" ON "empresa_encerramentos"("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "empresa_encerramentos_situacao_reativar_ate_idx" ON "empresa_encerramentos"("situacao", "reativar_ate");
-- No máximo um encerramento em andamento por empresa (o Prisma não descreve índice parcial)
CREATE UNIQUE INDEX IF NOT EXISTS "empresa_encerramentos_um_em_andamento" ON "empresa_encerramentos"("empresa_id") WHERE "situacao" = 'EM_ANDAMENTO';

CREATE TABLE IF NOT EXISTS "plataforma_config" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'frivo',
    "prazo_encerramento_dias" INTEGER NOT NULL DEFAULT 90,
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "plataforma_config_pkey" PRIMARY KEY ("id")
);
INSERT INTO "plataforma_config" ("id") VALUES ('frivo') ON CONFLICT ("id") DO NOTHING;

COMMIT;
