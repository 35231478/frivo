-- VÁRIOS DOCUMENTOS NA MESMA ADMISSÃO: os modelos que vão junto com o contrato, por cargo, obrigatórios ou voluntários.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Aplicar ANTES de publicar o código, e DEPOIS de
-- 2027-07-22_assinatura_reforcada.sql.
--
--  1. admissao_config.documentos_assinar (JSONB, nula): a lista de modelos. NULA = só o contrato, como hoje. Toda empresa que
--     já usa fica com ela NULA.
--  2. documento_emitidos.admissao_id / obrigatorio / ordem: de que admissão o documento faz parte. NULO = gerado na ficha.
--  3. documento_emitidos.recusado_em / recusa_motivo / recusa_ip / recusa_user_agent: a recusa do voluntário. NULAS = sem recusa.
--  4. assinatura_provas.sequencia_em: a hora em que a foto, o desenho e a localização foram colhidos, quando vieram de outra
--     assinatura da mesma admissão. NULA = colhidos na própria assinatura.
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhuma opção é ligada em empresa nenhuma.

ALTER TABLE "admissao_config" ADD COLUMN IF NOT EXISTS "documentos_assinar" JSONB;

ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "admissao_id" TEXT;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "obrigatorio" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "ordem" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "recusado_em" TIMESTAMP(3);
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "recusa_motivo" TEXT;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "recusa_ip" TEXT;
ALTER TABLE "documento_emitidos" ADD COLUMN IF NOT EXISTS "recusa_user_agent" TEXT;
CREATE INDEX IF NOT EXISTS "documento_emitidos_admissao_id_idx" ON "documento_emitidos" ("admissao_id");

ALTER TABLE "assinatura_provas" ADD COLUMN IF NOT EXISTS "sequencia_em" TIMESTAMP(3);

-- A chave estrangeira: a guarda olha a TABELA (conrelid), porque nome de constraint não é único no banco
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_emitidos_admissao_id_fkey' AND conrelid = '"documento_emitidos"'::regclass) THEN
    ALTER TABLE "documento_emitidos" ADD CONSTRAINT "documento_emitidos_admissao_id_fkey"
      FOREIGN KEY ("admissao_id") REFERENCES "admissoes" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
