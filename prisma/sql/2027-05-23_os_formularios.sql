-- OS IGUAL AO FIELD, PARTE 3 (docs/os-field/igual-ao-field.md): A ABA FORMULÁRIOS.
--
--   "formulario_campos"."pontos"   os pontos de cada opção da escolha ({ "Opção": n }); vazio = sem pontos
--   "os_formulario_estado"         o estado de cada formulário da OS: Público ou Privado e arquivado
--                                  (sem linha = Público e não arquivado)
--
-- Os pontos só somam na aba Formulários ("Pontos: n"); as respostas não mudam. Arquivar um formulário só o tira da
-- lista da aba: as respostas, as fotos e o relatório continuam como estão.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, CREATE TABLE/INDEX IF NOT EXISTS e
-- as FKs guardadas por conname. Nenhum INSERT, nenhum UPDATE. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon), depois do SQL da parte 2:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-23_os_formularios.sql

BEGIN;

ALTER TABLE "formulario_campos" ADD COLUMN IF NOT EXISTS "pontos" JSONB;

CREATE TABLE IF NOT EXISTS "os_formulario_estado" (
  "id"               TEXT         NOT NULL,
  "empresa_id"       TEXT         NOT NULL,
  "ordem_servico_id" TEXT         NOT NULL,
  "chave"            TEXT         NOT NULL,
  "privado"          BOOLEAN      NOT NULL DEFAULT false,
  "arquivado_em"     TIMESTAMP(3),
  "arquivado_por_id" TEXT,
  "atualizado_em"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_formulario_estado_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "os_formulario_estado_ordem_servico_id_chave_key" ON "os_formulario_estado"("ordem_servico_id", "chave");
CREATE INDEX IF NOT EXISTS "os_formulario_estado_empresa_id_idx" ON "os_formulario_estado"("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_formulario_estado_empresa_id_fkey') THEN
    ALTER TABLE "os_formulario_estado" ADD CONSTRAINT "os_formulario_estado_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_formulario_estado_ordem_servico_id_fkey') THEN
    ALTER TABLE "os_formulario_estado" ADD CONSTRAINT "os_formulario_estado_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_formulario_estado_arquivado_por_id_fkey') THEN
    ALTER TABLE "os_formulario_estado" ADD CONSTRAINT "os_formulario_estado_arquivado_por_id_fkey"
      FOREIGN KEY ("arquivado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
