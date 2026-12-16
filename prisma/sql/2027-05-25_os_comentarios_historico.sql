-- OS IGUAL AO FIELD, PARTE 5 (docs/os-field/igual-ao-field.md): COMENTÁRIOS E HISTÓRICO.
--
--   "os_comentarios_externos"   a comunicação externa da aba Comentários: a conversa com o cliente, que ele vê no
--                               Portal e recebe por e-mail. Fica fora de "os_comentarios" de propósito: lá é a
--                               conversa interna, e nenhuma consulta de lá pode trazer o que o cliente lê
--   "os_comentario_anexos"      os anexos de cada comentário (até 10, de até 2 MB)
--   "os_historico"."alteracoes" o que mudou ("Antes" → "Depois") e, nos envios, para quem foi. Vazio nos registros
--                               de antes: a aba mostra o texto de sempre
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e
-- as FKs guardadas por conname. Nenhum INSERT, nenhum UPDATE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do SQL da parte 4:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-25_os_comentarios_historico.sql

BEGIN;

ALTER TABLE "os_historico" ADD COLUMN IF NOT EXISTS "alteracoes" JSONB;

CREATE TABLE IF NOT EXISTS "os_comentarios_externos" (
  "id"               TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "ordem_servico_id" TEXT         NOT NULL,
  "usuario_id"       TEXT,
  "autor_nome"       TEXT         NOT NULL,
  "texto"            TEXT         NOT NULL,
  "destinatarios"    TEXT[]       NOT NULL DEFAULT ARRAY[]::TEXT[],
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_comentarios_externos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "os_comentarios_externos_ordem_servico_id_criado_em_idx" ON "os_comentarios_externos"("ordem_servico_id", "criado_em");
CREATE INDEX IF NOT EXISTS "os_comentarios_externos_empresa_id_idx" ON "os_comentarios_externos"("empresa_id");

CREATE TABLE IF NOT EXISTS "os_comentario_anexos" (
  "id"               TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "comentario_id"    TEXT         NOT NULL,
  "nome"             TEXT         NOT NULL,
  "tipo"             TEXT         NOT NULL,
  "tamanho"          INTEGER      NOT NULL,
  "conteudo"         TEXT         NOT NULL DEFAULT '',
  "chave_arquivo"    TEXT,
  "sha256"           TEXT,
  "arquivo_pendente" BOOLEAN      NOT NULL DEFAULT false,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_comentario_anexos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "os_comentario_anexos_comentario_id_idx" ON "os_comentario_anexos"("comentario_id");
CREATE INDEX IF NOT EXISTS "os_comentario_anexos_empresa_id_idx" ON "os_comentario_anexos"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentarios_externos_empresa_id_fkey') THEN
    ALTER TABLE "os_comentarios_externos" ADD CONSTRAINT "os_comentarios_externos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentarios_externos_ordem_servico_id_fkey') THEN
    ALTER TABLE "os_comentarios_externos" ADD CONSTRAINT "os_comentarios_externos_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentarios_externos_usuario_id_fkey') THEN
    ALTER TABLE "os_comentarios_externos" ADD CONSTRAINT "os_comentarios_externos_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentario_anexos_empresa_id_fkey') THEN
    ALTER TABLE "os_comentario_anexos" ADD CONSTRAINT "os_comentario_anexos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_comentario_anexos_comentario_id_fkey') THEN
    ALTER TABLE "os_comentario_anexos" ADD CONSTRAINT "os_comentario_anexos_comentario_id_fkey"
      FOREIGN KEY ("comentario_id") REFERENCES "os_comentarios_externos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
