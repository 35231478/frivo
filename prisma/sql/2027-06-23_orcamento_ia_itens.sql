-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FRIVO IA, FASE 3, ENTREGA B (21/12) — a lista de materiais e serviços lida dos documentos do orçamento
--
-- orcamento_ia_itens: cada linha da lista que sai dos documentos do "Elaborar com a IA" (projeto, memorial,
-- planilha do cliente, edital), com a quantidade, o documento e a página de onde saiu, e o produto ou serviço do
-- cadastro da empresa que corresponde a ela (ou nenhum: vira proposta de cadastro). Guarda a lista para não ler os
-- documentos de novo a cada visita e registra o que a pessoa levou ao orçamento.
--  - só texto e números: nenhum arquivo;
--  - documento_id fica vazio se o documento for excluído (a linha continua, sem o link da página);
--  - produto_id / servico_id sem chave estrangeira: o cadastro se inativa, não se apaga, e o id é conferido na
--    empresa a cada uso (um id de outra empresa ou inativo nunca vale);
--  - situacao: SUGERIDO (como saiu da leitura), DESCARTADO (a pessoa tirou) ou LEVADO (entrou no orçamento salvo).
--
-- Aditivo e idempotente: uma tabela nova, índices e chaves. Nenhuma tabela que já existe muda. Rodar de novo não
-- muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-23_orcamento_ia_itens.sql
--
-- Para desfazer:
--   DROP TABLE "orcamento_ia_itens";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "orcamento_ia_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "orcamento_id" TEXT NOT NULL,
    "documento_id" TEXT,
    "pagina" INTEGER,
    "trecho" TEXT,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "unidade" TEXT,
    "quantidade" DECIMAL(12,3),
    "produto_id" TEXT,
    "servico_id" TEXT,
    "candidatos" JSONB,
    "situacao" TEXT NOT NULL DEFAULT 'SUGERIDO',
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_ia_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "orcamento_ia_itens_orcamento_id_situacao_idx" ON "orcamento_ia_itens" ("orcamento_id", "situacao");
CREATE INDEX IF NOT EXISTS "orcamento_ia_itens_empresa_id_idx" ON "orcamento_ia_itens" ("empresa_id");
CREATE INDEX IF NOT EXISTS "orcamento_ia_itens_documento_id_idx" ON "orcamento_ia_itens" ("documento_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_itens_empresa_id_fkey') THEN
    ALTER TABLE "orcamento_ia_itens" ADD CONSTRAINT "orcamento_ia_itens_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_itens_orcamento_id_fkey') THEN
    ALTER TABLE "orcamento_ia_itens" ADD CONSTRAINT "orcamento_ia_itens_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_ia_itens_documento_id_fkey') THEN
    ALTER TABLE "orcamento_ia_itens" ADD CONSTRAINT "orcamento_ia_itens_documento_id_fkey"
      FOREIGN KEY ("documento_id") REFERENCES "orcamento_ia_documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferir:
-- SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
--  WHERE table_name = 'orcamento_ia_itens' ORDER BY ordinal_position;
