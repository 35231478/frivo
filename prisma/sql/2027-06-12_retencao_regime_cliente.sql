-- 17/12, item 3: regra automática de retenção federal pelo regime do cliente (Simples, Regime normal, Órgão público).
-- Só aditivo: o cliente ganha "órgão público" (padrão false) e a empresa a regra (JSON, vazio = desligada: tudo como antes).
ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "orgao_publico" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "regra_retencao" JSONB;
