-- Desconto por pavimento no orçamento: guarda como o desconto foi composto (o de cada pavimento e o da venda).
-- Só cria a coluna; idempotente. Nasce vazia (vazia = sem desconto por pavimento). Nenhum INSERT, UPDATE ou DELETE.
-- Rodar ANTES de publicar: o sistema novo lê esta coluna.
ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "descontos_pavimento" JSONB;
