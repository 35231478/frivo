-- Custo de pessoal — Lançamentos do mês (anotação do dono, 30/11): hora extra, bônus e desconto por colaborador.
-- Aditivo e idempotente (pode rodar mais de uma vez). Cria UMA tabela nova e mais nada: nenhuma coluna, linha, enum,
-- índice ou chave de tabela existente muda. Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- Regras (lib/folha/lancamentos.ts):
--  - competencia "AAAA-MM" (a mesma de folha_snapshots); tipo HORA_EXTRA | BONUS | DESCONTO (texto, sem enum);
--  - valor sempre positivo (o desconto subtrai na conta); por horas, horas × valor_hora = valor (gravado);
--  - quem lançou fica gravado pelo id e pelo NOME (a pessoa pode sair; o registro não some);
--  - "excluir" só marca excluido_em/excluido_por_nome: a folha é razão, a linha fica.

BEGIN;

CREATE TABLE IF NOT EXISTS "folha_lancamentos" (
  "id"                TEXT NOT NULL,
  "empresa_id"        TEXT NOT NULL,
  "colaborador_id"    TEXT NOT NULL,
  "competencia"       TEXT NOT NULL,
  "tipo"              TEXT NOT NULL,
  "data"              DATE NOT NULL,
  "horas"             DECIMAL(7,2),
  "valor_hora"        DECIMAL(12,2),
  "valor"             DECIMAL(12,2) NOT NULL,
  "observacao"        TEXT,
  "criado_por_id"     TEXT,
  "criado_por_nome"   TEXT NOT NULL,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "alterado_por_nome" TEXT,
  "alterado_em"       TIMESTAMP(3),
  "excluido_por_nome" TEXT,
  "excluido_em"       TIMESTAMP(3),
  CONSTRAINT "folha_lancamentos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_lancamentos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_lancamentos_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_lancamentos_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "folha_lancamentos_empresa_id_competencia_idx" ON "folha_lancamentos"("empresa_id", "competencia");
CREATE INDEX IF NOT EXISTS "folha_lancamentos_colaborador_id_competencia_idx" ON "folha_lancamentos"("colaborador_id", "competencia");

COMMIT;

-- Conferência (só leitura): a tabela existe e está vazia.
-- SELECT count(*) FROM "folha_lancamentos";
