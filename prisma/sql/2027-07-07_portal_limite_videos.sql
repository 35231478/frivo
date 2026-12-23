-- Portal do cliente: limite de vídeos por chamado e por dia, e a vaga de cada envio (conta também o que nunca termina).
-- SÓ ADITIVO: duas colunas com padrão e uma tabela nova. Não muda nem apaga nenhum dado existente. Idempotente.
-- Aplicar ANTES do deploy.
BEGIN;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "portal_videos_por_chamado" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "portal_videos_por_dia" INTEGER NOT NULL DEFAULT 10;
CREATE TABLE IF NOT EXISTS "portal_video_envios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "contato_cliente_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "partes" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluido_em" TIMESTAMP(3),
    CONSTRAINT "portal_video_envios_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "portal_video_envios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "portal_video_envios_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "portal_video_envios_client_id_key" ON "portal_video_envios"("client_id");
CREATE INDEX IF NOT EXISTS "portal_video_envios_empresa_id_cliente_id_criado_em_idx" ON "portal_video_envios"("empresa_id", "cliente_id", "criado_em");
CREATE INDEX IF NOT EXISTS "portal_video_envios_ordem_servico_id_idx" ON "portal_video_envios"("ordem_servico_id");
COMMIT;
