-- Pavimento e ambiente nos itens do orçamento e da OS (opcional). Só cria colunas; idempotente.
-- Nascem vazias (vazio = sem pavimento): nada muda para quem já usa. Nenhum INSERT, UPDATE ou DELETE.
-- Rodar ANTES de publicar: o sistema novo lê estas colunas.
ALTER TABLE "orcamento_servicos" ADD COLUMN IF NOT EXISTS "pavimento" TEXT;
ALTER TABLE "orcamento_servicos" ADD COLUMN IF NOT EXISTS "ambiente" TEXT;
ALTER TABLE "orcamento_produtos" ADD COLUMN IF NOT EXISTS "pavimento" TEXT;
ALTER TABLE "orcamento_produtos" ADD COLUMN IF NOT EXISTS "ambiente" TEXT;
ALTER TABLE "os_itens_orcamento" ADD COLUMN IF NOT EXISTS "pavimento" TEXT;
ALTER TABLE "os_itens_orcamento" ADD COLUMN IF NOT EXISTS "ambiente" TEXT;
