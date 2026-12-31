-- DOCUMENTOS EM LOTE: um modelo enviado para vários colaboradores já contratados, com a lista de quem falta assinar.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Aplicar ANTES de publicar o código, e DEPOIS de
-- 2027-07-23_admissao_varios_documentos.sql.
--
--  1. documento_lotes: o envio (que modelo, quem enviou, quando). `chave` é da tela: o mesmo clique não cria dois envios.
--  2. documento_emitidos.lote_id: de que envio o documento faz parte. NULO = gerado na ficha ou na admissão.
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhuma opção é ligada em empresa nenhuma.

CREATE TABLE IF NOT EXISTS "documento_lotes" (
  "id"            TEXT NOT NULL,
  "empresa_id"    TEXT NOT NULL,
  "modelo_id"     TEXT,
  "titulo"        TEXT NOT NULL,
  "chave"         TEXT NOT NULL,
  "criado_por_id" TEXT,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "documento_lotes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "documento_lotes_empresa_id_chave_key" ON "documento_lotes" ("empresa_id", "chave");
CREATE INDEX IF NOT EXISTS "documento_lotes_empresa_id_criado_em_idx" ON "documento_lotes" ("empresa_id", "criado_em");

ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "lote_id" TEXT;
CREATE INDEX IF NOT EXISTS "documento_emitidos_lote_id_idx" ON "documento_emitidos" ("lote_id");

-- As chaves estrangeiras: a guarda olha a TABELA (conrelid), porque nome de constraint não é único no banco
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_lotes_empresa_id_fkey' AND conrelid = '"documento_lotes"'::regclass) THEN
    ALTER TABLE "documento_lotes" ADD CONSTRAINT "documento_lotes_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_lotes_modelo_id_fkey' AND conrelid = '"documento_lotes"'::regclass) THEN
    ALTER TABLE "documento_lotes" ADD CONSTRAINT "documento_lotes_modelo_id_fkey"
      FOREIGN KEY ("modelo_id") REFERENCES "documento_modelos" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_lotes_criado_por_id_fkey' AND conrelid = '"documento_lotes"'::regclass) THEN
    ALTER TABLE "documento_lotes" ADD CONSTRAINT "documento_lotes_criado_por_id_fkey"
      FOREIGN KEY ("criado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_emitidos_lote_id_fkey' AND conrelid = '"documento_emitidos"'::regclass) THEN
    ALTER TABLE "documento_emitidos" ADD CONSTRAINT "documento_emitidos_lote_id_fkey"
      FOREIGN KEY ("lote_id") REFERENCES "documento_lotes" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
