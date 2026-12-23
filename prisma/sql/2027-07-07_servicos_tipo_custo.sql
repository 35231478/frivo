-- Serviços e produtos como no Conta Azul, lote 2 (só acrescenta; pode rodar mais de uma vez).
--  1. Tipo do serviço: PRESTADO (vendido), TOMADO (contratado de terceiros) ou AMBOS. Os serviços de hoje são prestados.
--  2. Valor de custo do serviço.
--  3. Centro de custo do serviço e do produto (opcional).

ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "tipo" TEXT NOT NULL DEFAULT 'PRESTADO';
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "valor_custo" DECIMAL(10,2);
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "centro_custo_id" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "centro_custo_id" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'servicos_tipo_valido') THEN
    ALTER TABLE "servicos" ADD CONSTRAINT "servicos_tipo_valido" CHECK ("tipo" IN ('PRESTADO', 'TOMADO', 'AMBOS'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'servicos_centro_custo_id_fkey') THEN
    ALTER TABLE "servicos" ADD CONSTRAINT "servicos_centro_custo_id_fkey"
      FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'produtos_centro_custo_id_fkey') THEN
    ALTER TABLE "produtos" ADD CONSTRAINT "produtos_centro_custo_id_fkey"
      FOREIGN KEY ("centro_custo_id") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "servicos_centro_custo_id_idx" ON "servicos" ("centro_custo_id");
CREATE INDEX IF NOT EXISTS "produtos_centro_custo_id_idx" ON "produtos" ("centro_custo_id");
