-- PROJETOS / OBRAS — O-4 (PR A): o plano de recebimento e a forma de faturamento por obra.
--
--   1. "projetos" (3 colunas opcionais e 1 com padrão): o plano de recebimento ("plano_recebimento": MEDICAO,
--      ENTRADA_PARCELAS, ENTREGA ou MISTO; vazio = não definido) e a forma de faturamento ("faturamento": SERVICO, o
--      padrão, ou SEPARADO — materiais e equipamentos à parte da mão de obra, com "divisao_tipo" PERCENTUAL ou VALOR e
--      "divisao_materiais").
--   2. "projeto_parcelas" (tabela nova): as linhas do plano (entrada, parcelas, valor na entrega), com vencimento e valor.
--   3. "contas_receber" (3 colunas opcionais): a obra da conta ("projeto_id"), a linha do plano que a gerou
--      ("projeto_parcela_id") e qual documento ela é ("projeto_documento": SERVICO ou MATERIAIS; vazio = único).
--      As contas a receber da obra SÃO as contas a receber do sistema: não há um segundo financeiro.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): colunas novas opcionais (a única
-- com NOT NULL tem padrão: "faturamento" = 'SERVICO', o que toda obra já fazia), uma tabela nova, índices e chaves
-- estrangeiras com os nomes que o Prisma gera. Nada existente é removido nem alterado; nenhuma linha muda além do
-- padrão da coluna nova; nenhum perfil é tocado. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (projetos), já em produção.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-16_projetos_o4_recebimento.sql

BEGIN;

ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "plano_recebimento" TEXT;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "faturamento" TEXT NOT NULL DEFAULT 'SERVICO';
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "divisao_tipo" TEXT;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "divisao_materiais" DECIMAL(14,2);

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "projeto_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "projeto_parcela_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "projeto_documento" TEXT;

CREATE TABLE IF NOT EXISTS "projeto_parcelas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "vencimento" DATE NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_parcelas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "projeto_parcelas_projeto_id_ordem_idx" ON "projeto_parcelas"("projeto_id", "ordem");

CREATE INDEX IF NOT EXISTS "projeto_parcelas_empresa_id_idx" ON "projeto_parcelas"("empresa_id");

CREATE INDEX IF NOT EXISTS "contas_receber_projeto_id_idx" ON "contas_receber"("projeto_id");

CREATE INDEX IF NOT EXISTS "contas_receber_projeto_parcela_id_idx" ON "contas_receber"("projeto_parcela_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_receber_projeto_id_fkey' AND conrelid = to_regclass('"contas_receber"')) THEN
    ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_receber_projeto_parcela_id_fkey' AND conrelid = to_regclass('"contas_receber"')) THEN
    ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_projeto_parcela_id_fkey"
      FOREIGN KEY ("projeto_parcela_id") REFERENCES "projeto_parcelas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_parcelas_projeto_id_fkey' AND conrelid = to_regclass('"projeto_parcelas"')) THEN
    ALTER TABLE "projeto_parcelas" ADD CONSTRAINT "projeto_parcelas_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
