-- Contracheques do contador (30/12/2026): a leitura de cada pessoa no mês e o código dela na folha do contador.
-- Só aditivo e idempotente: DUAS tabelas novas e os índices delas. Nenhum dado existente muda.
-- Aplicar ANTES de publicar o código. Depende de prisma/sql/2027-07-21_folha_do_mes.sql, já aplicado.
--
-- Regras (lib/folha/contracheques-server.ts):
--  - folha_contracheques: um por colaborador no mês, com o que o PDF trouxe. Importar o mês de novo substitui. O PDF da
--    pessoa fica em colaborador_documentos, na categoria contracheque, com o sigilo da folha;
--  - folha_codigos_contador: o código que o contador usa para cada colaborador, aprendido na primeira importação.

BEGIN;

CREATE TABLE IF NOT EXISTS "folha_contracheques" (
  "id"                 TEXT NOT NULL,
  "empresa_id"         TEXT NOT NULL,
  "colaborador_id"     TEXT NOT NULL,
  "competencia"        VARCHAR(7) NOT NULL,
  "modelo"             VARCHAR(20) NOT NULL,
  "codigo"             VARCHAR(20) NOT NULL,
  "nome"               VARCHAR(120) NOT NULL,
  "vencimentos"        DECIMAL(12,2) NOT NULL,
  "descontos"          DECIMAL(12,2) NOT NULL,
  "liquido"            DECIMAL(12,2) NOT NULL,
  "salario_base"       DECIMAL(12,2),
  "base_inss"          DECIMAL(12,2),
  "base_fgts"          DECIMAL(12,2),
  "fgts"               DECIMAL(12,2),
  "base_irrf"          DECIMAL(12,2),
  "rubricas"           JSONB NOT NULL,
  "documento_id"       TEXT,
  "importado_por_nome" TEXT NOT NULL,
  "importado_em"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_contracheques_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_contracheques_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_contracheques_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_contracheques_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "colaborador_documentos"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_contracheques_documento_id_key" ON "folha_contracheques"("documento_id");
CREATE UNIQUE INDEX IF NOT EXISTS "folha_contracheques_colaborador_id_competencia_key" ON "folha_contracheques"("colaborador_id", "competencia");
CREATE INDEX IF NOT EXISTS "folha_contracheques_empresa_id_competencia_idx" ON "folha_contracheques"("empresa_id", "competencia");

CREATE TABLE IF NOT EXISTS "folha_codigos_contador" (
  "id"             TEXT NOT NULL,
  "empresa_id"     TEXT NOT NULL,
  "colaborador_id" TEXT NOT NULL,
  "modelo"         VARCHAR(20) NOT NULL,
  "codigo"         VARCHAR(20) NOT NULL,
  "nome"           VARCHAR(120) NOT NULL,
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_codigos_contador_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_codigos_contador_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_codigos_contador_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_codigos_contador_empresa_id_modelo_codigo_key" ON "folha_codigos_contador"("empresa_id", "modelo", "codigo");
CREATE INDEX IF NOT EXISTS "folha_codigos_contador_colaborador_id_idx" ON "folha_codigos_contador"("colaborador_id");

COMMIT;
