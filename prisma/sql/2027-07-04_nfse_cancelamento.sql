-- Cancelamento da NFS-e autorizada pelo Frivo (lib/nfse/cancelamento*), pelo PlugNotas.
-- SÓ ADITIVO: colunas novas em "notas_fiscais" e "empresa_fiscal", todas vazias por padrão, e dois índices.
-- Não muda nenhum dado existente. Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Aplicar ANTES do deploy do PR do cancelamento.
BEGIN;

ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_status" VARCHAR(20);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_codigo" VARCHAR(2);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_motivo" TEXT;
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_resposta" TEXT;
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_protocolo" TEXT;
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_via" VARCHAR(20);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_pedido_em" TIMESTAMP(3);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_pedido_por" TEXT;
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelada_em" TIMESTAMP(3);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_efeitos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cancelamento_efeitos_em" TIMESTAMP(3);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "substitui_nota_id" TEXT;

CREATE INDEX IF NOT EXISTS "notas_fiscais_substitui_nota_id_idx" ON "notas_fiscais"("substitui_nota_id");
CREATE INDEX IF NOT EXISTS "notas_fiscais_cancelamento_status_idx" ON "notas_fiscais"("cancelamento_status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notas_fiscais_substitui_nota_id_fkey') THEN
    ALTER TABLE "notas_fiscais" ADD CONSTRAINT "notas_fiscais_substitui_nota_id_fkey"
      FOREIGN KEY ("substitui_nota_id") REFERENCES "notas_fiscais"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "cancelamento_prazo_tipo" VARCHAR(20);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "cancelamento_prazo_valor" INTEGER;

COMMIT;
