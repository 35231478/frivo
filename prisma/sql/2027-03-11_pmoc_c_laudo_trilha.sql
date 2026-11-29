-- =====================================================================================================================
-- PMOC PR C — decisão 6: a trilha do laudo da qualidade do ar (🔵 aditivo e idempotente)
--
-- Roda DEPOIS de 2027-03-10_pmoc_c_laudo_qualidade_ar.sql (já aplicado em produção), que criou "laudos_qualidade_ar".
--
--   "laudos_qualidade_ar_historico": quem registrou, alterou os dados, trocou o arquivo ou excluiu o laudo, quando e
--   o que mudou. O nome de quem fez fica gravado (a trilha não depende do usuário continuar existindo); apagar o laudo
--   apaga a trilha dele. Nenhum dado existente é alterado: os laudos já registrados começam sem trilha.
--
-- IDEMPOTENTE: IF NOT EXISTS na tabela e no índice; a chave estrangeira só é criada quando ainda não existe.
-- Pode rodar mais de uma vez. Não usa `prisma migrate`. Sem enum, sem UPDATE.
-- =====================================================================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS "laudos_qualidade_ar_historico" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "laudo_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "usuario_nome" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "detalhes" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "laudos_qualidade_ar_historico_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "laudos_qualidade_ar_historico_laudo_id_criado_em_idx" ON "laudos_qualidade_ar_historico"("laudo_id", "criado_em");

DO $$
DECLARE
  tabela CONSTANT regclass := to_regclass('"laudos_qualidade_ar_historico"');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'laudos_qualidade_ar_historico_laudo_id_fkey' AND conrelid = tabela) THEN
    ALTER TABLE "laudos_qualidade_ar_historico" ADD CONSTRAINT "laudos_qualidade_ar_historico_laudo_id_fkey"
      FOREIGN KEY ("laudo_id") REFERENCES "laudos_qualidade_ar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
