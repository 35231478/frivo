-- LEVA "TESTE DE CAMPO 05/12", PR R2: envio do relatório ao cliente.
--
--   "configuracoes" (tabela existente) ganha duas colunas NOVAS, com padrão:
--     - "relatorio_envio_modo": CONFERIR (o escritório confere e envia; o padrão pedido) | AUTOMATICO (sai por e-mail
--       quando a OS conclui). As linhas que já existem ficam com CONFERIR: nada sai sozinho.
--     - "relatorio_envio_mensagem": o modelo da mensagem da empresa; vazio = o texto padrão do sistema.
--
--   Tabelas NOVAS (nascem vazias):
--     "relatorio_links"   o link CURTO do relatório de uma atividade (/r/<codigo>): o código, quem criou, quando foi
--                         cancelado (cancelado = a mesma 404 do código que não existe) e a primeira abertura.
--     "relatorio_envios"  o registro de cada envio do relatório: a quem, por qual canal, quando, a situação, quem
--                         enviou (vazio = automático) e o link curto daquele envio (a abertura dele é o "aberto").
--   Chaves estrangeiras só NAS TABELAS NOVAS, apontando para empresas, atividades_os, ordens_servico,
--   contatos_cliente e usuarios.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN / CREATE TABLE / CREATE INDEX IF NOT EXISTS e cada
-- chave estrangeira só se ainda não existe NESTA tabela. Nenhum UPDATE, nenhum DELETE, nenhum enum, nenhum dado.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-14_relatorio_envio.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "relatorio_envio_modo" TEXT NOT NULL DEFAULT 'CONFERIR';
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "relatorio_envio_mensagem" TEXT;

CREATE TABLE IF NOT EXISTS "relatorio_links" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelado_em" TIMESTAMP(3),
    "cancelado_por_id" TEXT,
    "aberto_em" TIMESTAMP(3),
    "aberturas" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "relatorio_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_links_codigo_key" ON "relatorio_links"("codigo");
CREATE INDEX IF NOT EXISTS "relatorio_links_atividade_id_idx" ON "relatorio_links"("atividade_id");
CREATE INDEX IF NOT EXISTS "relatorio_links_empresa_id_idx" ON "relatorio_links"("empresa_id");

CREATE TABLE IF NOT EXISTS "relatorio_envios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "link_id" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "contato_id" TEXT,
    "destinatario_nome" TEXT,
    "destino" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'ENVIANDO',
    "erro" TEXT,
    "automatico" BOOLEAN NOT NULL DEFAULT false,
    "chave_automatica" TEXT,
    "enviado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "relatorio_envios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_envios_link_id_key" ON "relatorio_envios"("link_id");
CREATE UNIQUE INDEX IF NOT EXISTS "relatorio_envios_chave_automatica_key" ON "relatorio_envios"("chave_automatica");
CREATE INDEX IF NOT EXISTS "relatorio_envios_ordem_servico_id_idx" ON "relatorio_envios"("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "relatorio_envios_atividade_id_idx" ON "relatorio_envios"("atividade_id");
CREATE INDEX IF NOT EXISTS "relatorio_envios_empresa_id_criado_em_idx" ON "relatorio_envios"("empresa_id", "criado_em");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_links_empresa_id_fkey' AND conrelid = to_regclass('relatorio_links')) THEN
    ALTER TABLE "relatorio_links" ADD CONSTRAINT "relatorio_links_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_links_atividade_id_fkey' AND conrelid = to_regclass('relatorio_links')) THEN
    ALTER TABLE "relatorio_links" ADD CONSTRAINT "relatorio_links_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_links_criado_por_id_fkey' AND conrelid = to_regclass('relatorio_links')) THEN
    ALTER TABLE "relatorio_links" ADD CONSTRAINT "relatorio_links_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_links_cancelado_por_id_fkey' AND conrelid = to_regclass('relatorio_links')) THEN
    ALTER TABLE "relatorio_links" ADD CONSTRAINT "relatorio_links_cancelado_por_id_fkey" FOREIGN KEY ("cancelado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_empresa_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_ordem_servico_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_atividade_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_link_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "relatorio_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_contato_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_contato_id_fkey" FOREIGN KEY ("contato_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relatorio_envios_enviado_por_id_fkey' AND conrelid = to_regclass('relatorio_envios')) THEN
    ALTER TABLE "relatorio_envios" ADD CONSTRAINT "relatorio_envios_enviado_por_id_fkey" FOREIGN KEY ("enviado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
