-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FRIVO IA, FASE 3, ENTREGA C (22/12) — o preço pelo custo no "Elaborar com a IA" do orçamento
--
-- orcamento_preco_custo (tabela nova, uma linha por empresa): o que a empresa usa para chegar ao preço pelo custo,
-- em Configurações › Orçamentos e propostas:
--  - margem_pct: a margem padrão sobre o preço (%);
--  - impostos_pct: os impostos sobre a venda (%);
--  - custo_km: o custo por km rodado (R$), para a linha do deslocamento;
--  - custo_visita: o custo fixo por visita (R$).
--   Preço = custo ÷ (1 − margem − impostos). Sem custo, o preço fica em branco e marcado (nunca inventado).
--
-- orcamento_ia_itens (Entrega B) ganha duas colunas OPCIONAIS, vazias nas linhas que já existem:
--  - horas: as horas de mão de obra da linha de serviço (do documento, quando ele diz; senão a pessoa preenche);
--  - km: o km do deslocamento (ida e volta, somadas as visitas), na linha "DESLOCAMENTO" que a pessoa cria.
--   A coluna tipo (TEXT) passa a aceitar também o valor "DESLOCAMENTO"; nenhuma mudança de tipo de coluna.
--
-- Aditivo e idempotente: uma tabela nova, duas colunas opcionais, um índice único e uma chave. Nenhum dado muda.
-- Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_orcamento_preco_custo.sql
--
-- Para desfazer:
--   DROP TABLE "orcamento_preco_custo";
--   ALTER TABLE "orcamento_ia_itens" DROP COLUMN "horas", DROP COLUMN "km";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "orcamento_preco_custo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "margem_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "impostos_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "custo_km" DECIMAL(10,2),
    "custo_visita" DECIMAL(10,2),
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_por" TEXT,
    CONSTRAINT "orcamento_preco_custo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "orcamento_preco_custo_empresa_id_key" ON "orcamento_preco_custo" ("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_preco_custo_empresa_id_fkey' AND conrelid = '"orcamento_preco_custo"'::regclass) THEN
    ALTER TABLE "orcamento_preco_custo" ADD CONSTRAINT "orcamento_preco_custo_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "orcamento_ia_itens" ADD COLUMN IF NOT EXISTS "horas" DECIMAL(10,2);
ALTER TABLE "orcamento_ia_itens" ADD COLUMN IF NOT EXISTS "km" DECIMAL(10,2);

COMMIT;
