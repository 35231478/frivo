-- Retorno programado (aprovado em 09/12, PR 1 de 4): a PRÓXIMA MANUTENÇÃO combinada com o cliente sem contrato. É um
-- aviso, não uma OS: nada entra na agenda, na lista de OS, no faturamento ou nos indicadores.
--
--   "configuracoes"."retorno_aviso_dias": quantos dias antes da data prevista o retorno entra em Pendências como
--     "Confirmar manutenção". NOT NULL com DEFAULT 30 (o padrão de fábrica): toda empresa, já cadastrada ou nova, fica
--     com 30 dias até alguém mudar em Configurações › Retorno programado.
--   "configuracoes"."retorno_mensagem": o texto da mensagem pronta ao cliente. Vazio (NULL) = o texto de fábrica.
--   "retornos_programados": cada próxima manutenção (cliente, local, serviço, data prevista, situação, valor da última
--     vez só como previsão, a OS de origem e o que nasceu do "Cliente confirmou").
--   "retorno_programado_equipamentos": os equipamentos que cada retorno cobre.
--
-- Tabelas novas nascem VAZIAS. Nenhum cliente, OS, orçamento, contrato ou equipamento é criado, alterado ou apagado.
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas colunas e duas tabelas novas.
--
-- Prévia (antes de rodar; só leitura): as empresas que vão receber o padrão e se as tabelas já existem.
--   SELECT empresa_id FROM configuracoes ORDER BY empresa_id;
--   SELECT to_regclass('"retornos_programados"') AS retornos, to_regclass('"retorno_programado_equipamentos"') AS equipamentos;
--
-- Conferência (depois de rodar; só leitura):
--   SELECT empresa_id, retorno_aviso_dias, retorno_mensagem FROM configuracoes ORDER BY empresa_id;
--   SELECT count(*) AS retornos FROM retornos_programados;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-16_retorno_programado.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "retorno_aviso_dias" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "retorno_mensagem" TEXT;

CREATE TABLE IF NOT EXISTS "retornos_programados" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "unidade_id" TEXT,
    "tipo_os_id" TEXT,
    "data_prevista" DATE NOT NULL,
    "data_original" DATE,
    "situacao" TEXT NOT NULL DEFAULT 'PREVISTO',
    "valor_estimado" DECIMAL(12,2),
    "observacao" TEXT,
    "motivo" TEXT,
    "os_origem_id" TEXT,
    "os_gerada_id" TEXT,
    "orcamento_gerado_id" TEXT,
    "fechado_por_nome" TEXT,
    "fechado_em" TIMESTAMP(3),
    "criado_por_nome" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "retornos_programados_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "retorno_programado_equipamentos" (
    "retorno_id" TEXT NOT NULL,
    "equipamento_id" TEXT NOT NULL,
    CONSTRAINT "retorno_programado_equipamentos_pkey" PRIMARY KEY ("retorno_id", "equipamento_id")
);

CREATE INDEX IF NOT EXISTS "retornos_programados_empresa_id_situacao_data_prevista_idx" ON "retornos_programados"("empresa_id", "situacao", "data_prevista");
CREATE INDEX IF NOT EXISTS "retornos_programados_cliente_id_idx" ON "retornos_programados"("cliente_id");
CREATE INDEX IF NOT EXISTS "retornos_programados_unidade_id_idx" ON "retornos_programados"("unidade_id");
CREATE INDEX IF NOT EXISTS "retornos_programados_os_origem_id_idx" ON "retornos_programados"("os_origem_id");
CREATE INDEX IF NOT EXISTS "retorno_programado_equipamentos_equipamento_id_idx" ON "retorno_programado_equipamentos"("equipamento_id");

-- Chaves estrangeiras (cada uma só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_cliente_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_unidade_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_unidade_id_fkey"
      FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_tipo_os_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_tipo_os_id_fkey"
      FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_os_origem_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_os_origem_id_fkey"
      FOREIGN KEY ("os_origem_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_os_gerada_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_os_gerada_id_fkey"
      FOREIGN KEY ("os_gerada_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retornos_programados_orcamento_gerado_id_fkey' AND conrelid = to_regclass('"retornos_programados"')) THEN
    ALTER TABLE "retornos_programados" ADD CONSTRAINT "retornos_programados_orcamento_gerado_id_fkey"
      FOREIGN KEY ("orcamento_gerado_id") REFERENCES "orcamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retorno_programado_equipamentos_retorno_id_fkey' AND conrelid = to_regclass('"retorno_programado_equipamentos"')) THEN
    ALTER TABLE "retorno_programado_equipamentos" ADD CONSTRAINT "retorno_programado_equipamentos_retorno_id_fkey"
      FOREIGN KEY ("retorno_id") REFERENCES "retornos_programados"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'retorno_programado_equipamentos_equipamento_id_fkey' AND conrelid = to_regclass('"retorno_programado_equipamentos"')) THEN
    ALTER TABLE "retorno_programado_equipamentos" ADD CONSTRAINT "retorno_programado_equipamentos_equipamento_id_fkey"
      FOREIGN KEY ("equipamento_id") REFERENCES "equipamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
