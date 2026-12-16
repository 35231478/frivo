-- OS IGUAL AO FIELD, PARTE 2 (docs/os-field/igual-ao-field.md): ARQUIVAR A ATIVIDADE.
--
--   "atividades_os"."arquivada_em"      quando a atividade foi arquivada (vazio = na lista da OS)
--   "atividades_os"."arquivada_por_id"  quem arquivou (usuário; apagar o usuário deixa vazio)
--
-- Arquivar só tira a atividade da lista da OS: o status, a execução, os relatórios e o desempenho não mudam.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só ADD COLUMN IF NOT EXISTS e a FK guardada por conname.
-- Nenhum INSERT, nenhum UPDATE: as colunas nascem vazias e nenhuma atividade muda. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-22_atividade_arquivada.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "arquivada_em" TIMESTAMP(3);
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "arquivada_por_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividades_os_arquivada_por_id_fkey') THEN
    ALTER TABLE "atividades_os" ADD CONSTRAINT "atividades_os_arquivada_por_id_fkey"
      FOREIGN KEY ("arquivada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
