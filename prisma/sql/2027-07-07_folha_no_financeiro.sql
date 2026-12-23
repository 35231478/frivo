-- Lançar a folha no financeiro (23/12/2026): as contas a pagar que nasceram do fechamento da folha de cada mês.
-- Só aditivo e idempotente: DUAS tabelas novas, os índices delas e UMA coluna nova (vazia) em configuracoes.
-- Nenhum dado existente muda. Aplicar ANTES de publicar o código.
--
-- Regras (lib/folha/financeiro-server.ts):
--  - folha_financeiro: uma linha por empresa e competência, a trava de quem lança e de quem reabre;
--  - folha_financeiro_itens: uma linha por conta que a folha gera ("SALARIO:<colaborador>", "FGTS"...). A chave é única no
--    mês: a mesma folha não vira conta duas vezes. Conta cancelada libera a chave para lançar de novo;
--  - configuracoes.folha_financeiro: quais itens viram conta, com categoria, centro de custo, fornecedor e vencimento.
--    Vazia, vale o padrão do regime tributário da empresa.

BEGIN;

CREATE TABLE IF NOT EXISTS "folha_financeiro" (
  "id"                TEXT NOT NULL,
  "empresa_id"        TEXT NOT NULL,
  "competencia"       VARCHAR(7) NOT NULL,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reaberta_em"       TIMESTAMP(3),
  "reaberta_por_nome" TEXT,
  CONSTRAINT "folha_financeiro_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_financeiro_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_financeiro_empresa_id_competencia_key" ON "folha_financeiro"("empresa_id", "competencia");

CREATE TABLE IF NOT EXISTS "folha_financeiro_itens" (
  "id"               TEXT NOT NULL,
  "empresa_id"       TEXT NOT NULL,
  "folha_id"         TEXT NOT NULL,
  "chave"            VARCHAR(80) NOT NULL,
  "item"             VARCHAR(30) NOT NULL,
  "conta_pagar_id"   TEXT,
  "valor_folha"      DECIMAL(12,2) NOT NULL,
  "sigilosa"         BOOLEAN NOT NULL DEFAULT true,
  "lancado_por_id"   TEXT,
  "lancado_por_nome" TEXT NOT NULL,
  "lancado_em"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_financeiro_itens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_financeiro_itens_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_financeiro_itens_folha_id_fkey" FOREIGN KEY ("folha_id") REFERENCES "folha_financeiro"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_financeiro_itens_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_financeiro_itens_folha_id_chave_key" ON "folha_financeiro_itens"("folha_id", "chave");
CREATE UNIQUE INDEX IF NOT EXISTS "folha_financeiro_itens_conta_pagar_id_key" ON "folha_financeiro_itens"("conta_pagar_id");
CREATE INDEX IF NOT EXISTS "folha_financeiro_itens_empresa_id_idx" ON "folha_financeiro_itens"("empresa_id");

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "folha_financeiro" JSONB;

COMMIT;
