-- FOTOS DO VEÍCULO PELO APP ("Pedir fotos ao responsável", pedido do Edione em 07/12). Uma tabela nova, aditiva:
--
--   "veiculo_pedidos_fotos"  o pedido do escritório (tela do veículo) para o responsável do veículo fotografá-lo pelo
--                            app: o colaborador responsável NA HORA DO PEDIDO (tecnico_id), quem pediu e quando, os
--                            ângulos pedidos (padrão: os 4), e o fim do pedido — atendido (atendido_em e o envio do
--                            aparelho, atendido_client_id: reenviar não grava de novo) ou cancelado (cancelado_em).
--                            Um aberto por veículo (o código garante, com trava por veículo).
--
-- A tabela nasce VAZIA: nenhum veículo, colaborador ou empresa existente muda. Sem pedido, nada aparece no app.
-- Chaves estrangeiras: a empresa, o veículo e o colaborador apagados levam os pedidos deles (CASCADE); o usuário que
-- pediu apagado só solta a referência (SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum INSERT, nenhum enum,
-- nenhuma coluna em tabela existente. Não usa `prisma migrate`.
--
-- Conferência ANTES (a tabela ainda não existe: dá 0):
--   SELECT count(*) AS tabela FROM information_schema.tables WHERE table_name = 'veiculo_pedidos_fotos';
--
-- Conferência DEPOIS (a tabela existe e está vazia):
--   SELECT count(*) AS pedidos FROM veiculo_pedidos_fotos;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-30_veiculo_pedido_fotos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "veiculo_pedidos_fotos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "veiculo_id" TEXT NOT NULL,
    "tecnico_id" TEXT NOT NULL,
    "pedido_por_id" TEXT,
    "pedido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "angulos" TEXT[] DEFAULT ARRAY['FRENTE', 'TRASEIRA', 'LATERAL_ESQUERDA', 'LATERAL_DIREITA']::TEXT[],
    "atendido_em" TIMESTAMP(3),
    "atendido_client_id" TEXT,
    "cancelado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "veiculo_pedidos_fotos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "veiculo_pedidos_fotos_empresa_id_tecnico_id_idx" ON "veiculo_pedidos_fotos"("empresa_id", "tecnico_id");
CREATE INDEX IF NOT EXISTS "veiculo_pedidos_fotos_veiculo_id_idx" ON "veiculo_pedidos_fotos"("veiculo_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'veiculo_pedidos_fotos_empresa_id_fkey' AND conrelid = to_regclass('"veiculo_pedidos_fotos"')
  ) THEN
    ALTER TABLE "veiculo_pedidos_fotos" ADD CONSTRAINT "veiculo_pedidos_fotos_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'veiculo_pedidos_fotos_veiculo_id_fkey' AND conrelid = to_regclass('"veiculo_pedidos_fotos"')
  ) THEN
    ALTER TABLE "veiculo_pedidos_fotos" ADD CONSTRAINT "veiculo_pedidos_fotos_veiculo_id_fkey"
      FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'veiculo_pedidos_fotos_tecnico_id_fkey' AND conrelid = to_regclass('"veiculo_pedidos_fotos"')
  ) THEN
    ALTER TABLE "veiculo_pedidos_fotos" ADD CONSTRAINT "veiculo_pedidos_fotos_tecnico_id_fkey"
      FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'veiculo_pedidos_fotos_pedido_por_id_fkey' AND conrelid = to_regclass('"veiculo_pedidos_fotos"')
  ) THEN
    ALTER TABLE "veiculo_pedidos_fotos" ADD CONSTRAINT "veiculo_pedidos_fotos_pedido_por_id_fkey"
      FOREIGN KEY ("pedido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
