-- PMOC PR C (C3) — LAUDO DA QUALIDADE DO AR: o laudo da análise da qualidade do ar de cada LOCAL do cliente
-- (RE ANVISA 09/2003), com o aviso de vencimento.
--
-- O que entra (tudo ADITIVO; nada é removido nem alterado, nenhum dado existente muda):
--   1. "laudos_qualidade_ar": uma linha por laudo — local (unidade), data da coleta, laboratório, validade,
--      resultado ('CONFORME' | 'NAO_CONFORME', TEXTO: sem enum), observação e o arquivo. O arquivo fica no
--      armazenamento (lib/arquivos: "chave_arquivo" + "sha256"); só fica no banco ("conteudo") quando o
--      armazenamento falhou ou está desligado ("arquivo_pendente"). Excluir só desativa ("ativo").
--   2. "pmoc_configuracoes"."dias_aviso_laudo": a antecedência do aviso de vencimento do laudo, por empresa.
--      Coluna nova com PADRÃO 30 — a linha que já existe passa a ler 30 sem nenhum UPDATE.
--   3. "laudos_qualidade_ar_historico": a trilha do laudo (decisão 6) — quem registrou, alterou os dados, trocou o
--      arquivo ou excluiu, quando e o que mudou. O nome de quem fez fica gravado; apagar o laudo apaga a trilha dele.
--
-- IDEMPOTENTE: IF NOT EXISTS na tabela, na coluna e nos índices; a chave estrangeira só é criada quando ainda
-- não existe. Pode rodar mais de uma vez. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "laudos_qualidade_ar" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "unidade_id" TEXT NOT NULL,
    "data_coleta" DATE NOT NULL,
    "laboratorio" TEXT NOT NULL,
    "validade" DATE NOT NULL,
    "resultado" TEXT NOT NULL,
    "observacao" TEXT,
    "arquivo_nome" TEXT NOT NULL,
    "arquivo_tipo" TEXT NOT NULL,
    "arquivo_tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "laudos_qualidade_ar_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "laudos_qualidade_ar_empresa_id_ativo_idx" ON "laudos_qualidade_ar"("empresa_id", "ativo");
CREATE INDEX IF NOT EXISTS "laudos_qualidade_ar_unidade_id_data_coleta_idx" ON "laudos_qualidade_ar"("unidade_id", "data_coleta");

DO $$
DECLARE
  tabela CONSTANT regclass := to_regclass('"laudos_qualidade_ar"');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'laudos_qualidade_ar_unidade_id_fkey' AND conrelid = tabela) THEN
    ALTER TABLE "laudos_qualidade_ar" ADD CONSTRAINT "laudos_qualidade_ar_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "pmoc_configuracoes" ADD COLUMN IF NOT EXISTS "dias_aviso_laudo" INTEGER NOT NULL DEFAULT 30;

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
