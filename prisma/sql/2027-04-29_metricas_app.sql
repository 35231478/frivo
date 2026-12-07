-- ITEM 9 (2ª rodada): PAINEL INTERNO DE MÉTRICAS DO APP. Uma coluna nova em "configuracoes" e uma tabela nova, as duas
-- aditivas:
--
--   "configuracoes"."app_medir_uso"  BOOLEAN NOT NULL DEFAULT true: "Medir o uso do app" (Equipes › App do colaborador).
--                                    Ligado (padrão de fábrica), o app mede o próprio uso e o painel Métricas do app
--                                    aparece; desligado, o app não mede, o servidor descarta o que chegar e o painel some.
--   "app_metricas"                   o que o app mediu, uma linha por envio: toques por equipamento, segundos de tela
--                                    com a OS aberta, fotos da câmera rápida com o equipamento sugerido e quantas o
--                                    técnico trocou, e o fim do serviço e o toque em Concluir (horas do aparelho).
--                                    Sem FK de propósito, como "ia_uso": a medição não trava exclusões.
--
-- As linhas que já existem em "configuracoes" recebem o padrão de fábrica pelo próprio DEFAULT (true). A tabela nasce
-- vazia. Nada já gravado muda: as métricas de materiais, acompanhante, aceite usam o que o app já grava hoje.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum, nenhuma
-- chave estrangeira. Não usa `prisma migrate`.
--
-- Conferência ANTES (a coluna e a tabela ainda não existem: as duas contagens dão 0):
--   SELECT count(*) AS coluna FROM information_schema.columns
--    WHERE table_name = 'configuracoes' AND column_name = 'app_medir_uso';
--   SELECT count(*) AS tabela FROM information_schema.tables WHERE table_name = 'app_metricas';
--
-- Conferência DEPOIS (todas as empresas com a medição ligada; a tabela vazia):
--   SELECT app_medir_uso, count(*) FROM configuracoes GROUP BY app_medir_uso;
--   SELECT count(*) AS medicoes FROM app_metricas;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-29_metricas_app.sql

BEGIN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_medir_uso" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "app_metricas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "equipamento_id" TEXT,
    "toques" INTEGER,
    "segundos" INTEGER,
    "fotos" INTEGER,
    "fotos_corrigidas" INTEGER,
    "fim_servico_em" TIMESTAMP(3),
    "concluido_em" TIMESTAMP(3),
    "registrado_em" TIMESTAMP(3) NOT NULL,
    "recebido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_metricas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "app_metricas_empresa_id_registrado_em_idx" ON "app_metricas"("empresa_id", "registrado_em");
CREATE INDEX IF NOT EXISTS "app_metricas_atividade_id_idx" ON "app_metricas"("atividade_id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_metricas_empresa_id_client_id_key" ON "app_metricas"("empresa_id", "client_id");

COMMIT;
