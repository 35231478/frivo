-- SEGUNDA RODADA DO APP, item 8 (A16): o tipo do equipamento no cadastro em campo, com confirmação só na dúvida.
--
--   "configuracoes" (tabela existente) ganha UMA coluna nova, vazia:
--     - "app_tipo_equipamento_regras" (JSON): as regras da empresa (ligado, o que decide o tipo, a concordância mínima
--       do modelo e a faixa de capacidade por tipo). Vazia = o padrão de fábrica do código
--       (lib/tecnico/tipo-sugestao › REGRAS_TIPO_PADRAO). As empresas que já existem ficam vazias = o padrão.
--
--   Tabela NOVA (nasce vazia):
--     - "tipos_equipamento_modelo": o tipo que um técnico deixou ao corrigir o app, por marca + modelo, em cada
--       empresa ("a correção ensina por modelo"). Uma linha por modelo e empresa. O histórico que já existe NÃO é
--       copiado para cá: a contagem dos equipamentos da empresa com o mesmo modelo é lida na hora.
--   Apagar a empresa apaga as linhas (CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS e a chave
-- estrangeira só se ainda não existe. Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-24_app_tipo_equipamento.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_tipo_equipamento_regras" JSONB;

CREATE TABLE IF NOT EXISTS "tipos_equipamento_modelo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "marca_chave" TEXT NOT NULL DEFAULT '',
    "modelo_chave" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tipo_anterior" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'APP_CADASTRO',
    "usuario_id" TEXT,
    "equipamento_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tipos_equipamento_modelo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "tipos_equipamento_modelo_empresa_marca_modelo_key" ON "tipos_equipamento_modelo"("empresa_id", "marca_chave", "modelo_chave");

DO $$ BEGIN
  -- a chave desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tipos_equipamento_modelo_empresa_id_fkey' AND conrelid = '"tipos_equipamento_modelo"'::regclass) THEN
    ALTER TABLE "tipos_equipamento_modelo" ADD CONSTRAINT "tipos_equipamento_modelo_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
