-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- IMPORTAÇÕES (23/12, paridade com o Conta Azul) — os lançamentos de cada arquivo da fila
--
-- Um arquivo pode trazer vários lançamentos: um PDF com cinco notas vira cinco linhas aqui, cada uma com a
-- página de onde saiu, o lado (despesa ou receita), a leitura e a situação dela. O documento só sai de
-- Pendentes quando o último lançamento dele é criado ou descartado.
--
-- Depende de prisma/sql/2027-06-30_importacoes_fila.sql (a tabela documentos_importados): rode aquele antes.
-- O documento que já está na fila continua valendo sem linha aqui: conta como um lançamento de despesa só.
--
-- Aditivo e idempotente: uma tabela nova. Nenhum UPDATE, nenhum DELETE e nenhuma coluna nova nas tabelas que já
-- existem. Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-05_importacoes_lancamentos.sql
--
-- Para desfazer: DROP TABLE "documentos_importados_lancamentos";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "documentos_importados_lancamentos" (
  "id"                TEXT         NOT NULL,
  "empresa_id"        TEXT         NOT NULL,
  "documento_id"      TEXT         NOT NULL,
  -- A ordem do lançamento no arquivo (1, 2, 3…)
  "ordem"             INTEGER      NOT NULL,
  -- A página do PDF de onde saiu (a 1ª, quando ocupa mais de uma); vazia no XML e quando não deu para saber
  "pagina"            INTEGER,
  -- DESPESA (vira conta a pagar) ou RECEITA (vira conta a receber)
  "lado"              TEXT         NOT NULL DEFAULT 'DESPESA',
  -- A leitura dos dois lados (fornecedor e cliente, valor, vencimento…); vazia quando não deu para ler
  "leitura"           JSONB,
  -- PENDENTE, LANCADO ou DESCARTADO
  "situacao"          TEXT         NOT NULL DEFAULT 'PENDENTE',
  "conta_pagar_id"    TEXT,
  "conta_receber_id"  TEXT,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvido_em"      TIMESTAMP(3),
  "resolvido_por_id"  TEXT,
  CONSTRAINT "documentos_importados_lancamentos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "documentos_importados_lancamentos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_lancamentos_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos_importados"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_lancamentos_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_lancamentos_conta_receber_id_fkey" FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_lancamentos_resolvido_por_id_fkey" FOREIGN KEY ("resolvido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_lancamentos_lado_check" CHECK ("lado" IN ('DESPESA', 'RECEITA')),
  CONSTRAINT "documentos_importados_lancamentos_situacao_check" CHECK ("situacao" IN ('PENDENTE', 'LANCADO', 'DESCARTADO')),
  CONSTRAINT "documentos_importados_lancamentos_ordem_check" CHECK ("ordem" >= 1),
  CONSTRAINT "documentos_importados_lancamentos_pagina_check" CHECK ("pagina" IS NULL OR "pagina" >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS "documentos_importados_lancamentos_documento_id_ordem_key" ON "documentos_importados_lancamentos" ("documento_id", "ordem");
CREATE INDEX IF NOT EXISTS "documentos_importados_lancamentos_empresa_id_situacao_idx" ON "documentos_importados_lancamentos" ("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "documentos_importados_lancamentos_conta_pagar_id_idx" ON "documentos_importados_lancamentos" ("conta_pagar_id");
CREATE INDEX IF NOT EXISTS "documentos_importados_lancamentos_conta_receber_id_idx" ON "documentos_importados_lancamentos" ("conta_receber_id");

COMMIT;
