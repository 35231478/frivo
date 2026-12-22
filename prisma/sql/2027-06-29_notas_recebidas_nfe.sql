-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- NOTAS RECEBIDAS (21/12, paridade com o Conta Azul) — PR3: as NF-e recebidas da SEFAZ e a manifestação
--
-- As NF-e emitidas contra o CNPJ da empresa chegam pela Distribuição DF-e do PlugNotas (a "Ciência da
-- operação" o PlugNotas faz sozinho; o XML completo chega depois dela). A empresa responde com a
-- manifestação conclusiva: Confirmação da operação, Desconhecimento da operação ou Operação não realizada.
--
-- 1) notas_recebidas: a última manifestação da nota (qual, se a SEFAZ já registrou, quando, a resposta e a
--    justificativa da "Operação não realizada"). Vazias para as NFS-e e para as NF-e sem manifestação.
-- 2) empresa_fiscal: quando a busca das NF-e foi ligada no PlugNotas (as empresas que ligaram a busca no
--    PR1 têm a NF-e ligada sozinha na próxima busca, uma vez).
--
-- Aditivo e idempotente: só colunas novas e opcionais. Nenhum UPDATE, nenhum DELETE, nenhum enum novo
-- (a manifestação e a situação dela são texto com CHECK). Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_notas_recebidas_nfe.sql
--
-- Para desfazer: ALTER TABLE "notas_recebidas" DROP COLUMN das 5 colunas "manifestacao_*" e "manifestacao";
-- ALTER TABLE "empresa_fiscal" DROP COLUMN "recebidas_nfe_em".
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

-- 1) A manifestação da NF-e recebida
ALTER TABLE "notas_recebidas" ADD COLUMN IF NOT EXISTS "manifestacao" TEXT;
ALTER TABLE "notas_recebidas" ADD COLUMN IF NOT EXISTS "manifestacao_situacao" TEXT;
ALTER TABLE "notas_recebidas" ADD COLUMN IF NOT EXISTS "manifestacao_em" TIMESTAMP(3);
ALTER TABLE "notas_recebidas" ADD COLUMN IF NOT EXISTS "manifestacao_resposta" TEXT;
ALTER TABLE "notas_recebidas" ADD COLUMN IF NOT EXISTS "manifestacao_justificativa" TEXT;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('notas_recebidas_manifestacao_check', 'CHECK ("manifestacao" IS NULL OR "manifestacao" IN (''CIENCIA'', ''CONFIRMACAO'', ''DESCONHECIMENTO'', ''NAO_REALIZADA''))'),
    ('notas_recebidas_manifestacao_situacao_check', 'CHECK ("manifestacao_situacao" IS NULL OR "manifestacao_situacao" IN (''PROCESSANDO'', ''REGISTRADA'', ''REJEITADA''))')
  ) AS t(nome, def)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = c.nome AND conrelid = '"notas_recebidas"'::regclass) THEN
      EXECUTE format('ALTER TABLE "notas_recebidas" ADD CONSTRAINT %I %s', c.nome, c.def);
    END IF;
  END LOOP;
END $$;

-- 2) Quando a busca das NF-e foi ligada no PlugNotas
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "recebidas_nfe_em" TIMESTAMP(3);

COMMIT;

-- Conferir:
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'notas_recebidas' AND column_name LIKE 'manifestacao%';
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'empresa_fiscal' AND column_name = 'recebidas_nfe_em';
