-- SEGUNDA RODADA DO APP, item 6 (A13): primeiro acesso guiado no app do técnico.
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, vazia:
--     - "app_primeiro_acesso": o guia da empresa (Equipes > App do colaborador; hoje pela API): liga/desliga, o modo
--       de cada item (OBRIGATORIO | RECOMENDADO | DESLIGADO) e o texto próprio da empresa na ciência da LGPD.
--       Vazia = o padrão de fábrica do código (lib/tecnico/primeiro-acesso › REGRAS_PRIMEIRO_ACESSO_PADRAO: guia ligado).
--       As empresas que já existem ficam vazias (= padrão de fábrica); nenhuma linha é alterada.
--
--   Tabela NOVA (nasce vazia):
--     "app_primeiro_acesso_registros"  o que o técnico registrou no guia e precisa ficar no servidor: dados do cadastro
--                                      conferidos (ou o aviso ao escritório), dados de pagamento conferidos e a ciência
--                                      da LGPD com a versão e o texto lido. Vem da fila do aparelho (idempotente pelo
--                                      client_id do usuário).
--   Chaves estrangeiras só NA TABELA NOVA, apontando para empresas e usuarios.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE TABLE / CREATE INDEX IF NOT EXISTS e cada
-- chave estrangeira só se ainda não existe NESTA tabela. Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhum dado.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-22_app_primeiro_acesso.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_primeiro_acesso" JSONB;

CREATE TABLE IF NOT EXISTS "app_primeiro_acesso_registros" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "resultado" TEXT NOT NULL,
    "versao" TEXT,
    "texto" TEXT,
    "client_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_primeiro_acesso_registros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "app_primeiro_acesso_registros_usuario_id_client_id_key" ON "app_primeiro_acesso_registros"("usuario_id", "client_id");
CREATE INDEX IF NOT EXISTS "app_primeiro_acesso_registros_empresa_id_usuario_id_item_idx" ON "app_primeiro_acesso_registros"("empresa_id", "usuario_id", "item");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_primeiro_acesso_registros_empresa_id_fkey' AND conrelid = to_regclass('app_primeiro_acesso_registros')) THEN
    ALTER TABLE "app_primeiro_acesso_registros" ADD CONSTRAINT "app_primeiro_acesso_registros_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_primeiro_acesso_registros_usuario_id_fkey' AND conrelid = to_regclass('app_primeiro_acesso_registros')) THEN
    ALTER TABLE "app_primeiro_acesso_registros" ADD CONSTRAINT "app_primeiro_acesso_registros_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
