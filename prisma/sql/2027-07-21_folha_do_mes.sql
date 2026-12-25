-- Folha do mês (25/12/2026): adiantamento de salário, item fixo e benefício em cartão ou direto.
-- Só aditivo e idempotente: QUATRO tabelas novas, os índices delas e UMA coluna nova (vazia) em colaborador_folha.
-- Nenhum dado existente muda. Aplicar ANTES de publicar o código.
--
-- Regras (lib/folha/financeiro-server.ts e lib/folha/vales-server.ts):
--  - folha_itens_fixos: o que o colaborador recebe todo mês além do salário (assiduidade, gratificação, comissão,
--    pró-labore), com a categoria dele. Tirado da ficha, a linha fica marcada em removido_em;
--  - folha_ajustes_mes: a exceção de um mês só. ITEM_FORA: o item fixo não entra naquele mês. PAGO_EM: o benefício sai
--    no cartão ou direto naquele mês;
--  - folha_vales: o adiantamento de salário. O valor e o cancelamento são os da conta a pagar dele;
--  - folha_vale_descontos: quanto de cada adiantamento a folha gerada do mês descontou. Reabrir o mês apaga o desconto;
--  - colaborador_folha.beneficios_pago_em: a exceção do colaborador, por benefício. Vazia, vale o padrão da empresa.

BEGIN;

CREATE TABLE IF NOT EXISTS "folha_itens_fixos" (
  "id"              TEXT NOT NULL,
  "empresa_id"      TEXT NOT NULL,
  "colaborador_id"  TEXT NOT NULL,
  "nome"            VARCHAR(60) NOT NULL,
  "valor"           DECIMAL(12,2) NOT NULL,
  "categoria_id"    TEXT,
  "com_encargos"    BOOLEAN NOT NULL DEFAULT true,
  "criado_por_nome" TEXT NOT NULL,
  "criado_em"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removido_em"     TIMESTAMP(3),
  CONSTRAINT "folha_itens_fixos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_itens_fixos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_itens_fixos_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_itens_fixos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "folha_itens_fixos_empresa_id_idx" ON "folha_itens_fixos"("empresa_id");
CREATE INDEX IF NOT EXISTS "folha_itens_fixos_colaborador_id_idx" ON "folha_itens_fixos"("colaborador_id");

CREATE TABLE IF NOT EXISTS "folha_ajustes_mes" (
  "id"              TEXT NOT NULL,
  "empresa_id"      TEXT NOT NULL,
  "colaborador_id"  TEXT NOT NULL,
  "competencia"     VARCHAR(7) NOT NULL,
  "tipo"            VARCHAR(20) NOT NULL,
  "referencia"      VARCHAR(40) NOT NULL,
  "valor"           VARCHAR(20),
  "criado_por_nome" TEXT NOT NULL,
  "criado_em"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_ajustes_mes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_ajustes_mes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_ajustes_mes_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_ajustes_mes_colaborador_id_competencia_tipo_referenci_key" ON "folha_ajustes_mes"("colaborador_id", "competencia", "tipo", "referencia");
CREATE INDEX IF NOT EXISTS "folha_ajustes_mes_empresa_id_competencia_idx" ON "folha_ajustes_mes"("empresa_id", "competencia");

CREATE TABLE IF NOT EXISTS "folha_vales" (
  "id"              TEXT NOT NULL,
  "empresa_id"      TEXT NOT NULL,
  "colaborador_id"  TEXT NOT NULL,
  "conta_pagar_id"  TEXT NOT NULL,
  "data"            DATE NOT NULL,
  "competencia"     VARCHAR(7) NOT NULL,
  "meses"           INTEGER NOT NULL DEFAULT 1,
  "criado_por_nome" TEXT NOT NULL,
  "criado_em"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_vales_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_vales_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_vales_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_vales_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_vales_conta_pagar_id_key" ON "folha_vales"("conta_pagar_id");
CREATE INDEX IF NOT EXISTS "folha_vales_empresa_id_colaborador_id_idx" ON "folha_vales"("empresa_id", "colaborador_id");

CREATE TABLE IF NOT EXISTS "folha_vale_descontos" (
  "id"             TEXT NOT NULL,
  "empresa_id"     TEXT NOT NULL,
  "vale_id"        TEXT NOT NULL,
  "colaborador_id" TEXT NOT NULL,
  "competencia"    VARCHAR(7) NOT NULL,
  "valor"          DECIMAL(12,2) NOT NULL,
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "folha_vale_descontos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "folha_vale_descontos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "folha_vale_descontos_vale_id_fkey" FOREIGN KEY ("vale_id") REFERENCES "folha_vales"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "folha_vale_descontos_vale_id_competencia_key" ON "folha_vale_descontos"("vale_id", "competencia");
CREATE INDEX IF NOT EXISTS "folha_vale_descontos_empresa_id_competencia_idx" ON "folha_vale_descontos"("empresa_id", "competencia");

ALTER TABLE "colaborador_folha" ADD COLUMN IF NOT EXISTS "beneficios_pago_em" JSONB;

COMMIT;
