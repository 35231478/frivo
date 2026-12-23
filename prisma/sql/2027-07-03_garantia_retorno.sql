-- Lote 8 (auditoria de padrão Field): garantia e retorno. Só cria colunas, chave e índice; idempotente.
-- 1) Prazo da garantia do serviço, em dias, contado da conclusão da OS (Configurações › Ordens de serviço)
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "garantia_servico_dias" INTEGER NOT NULL DEFAULT 90;
-- 2) OS de garantia: não gera cobrança e aponta a OS do serviço original
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "em_garantia" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "garantia_de_os_id" TEXT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ordens_servico_garantia_de_os_id_fkey' AND conrelid = '"ordens_servico"'::regclass) THEN
    ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_garantia_de_os_id_fkey"
      FOREIGN KEY ("garantia_de_os_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "ordens_servico_garantia_de_os_id_idx" ON "ordens_servico"("garantia_de_os_id");
-- 3) Garantia do fabricante da peça, em meses, contada da conclusão da OS em que foi usada
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "garantia_fabricante_meses" INTEGER;
