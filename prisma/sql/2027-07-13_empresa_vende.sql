-- Dados da empresa como no Conta Azul: o que a empresa vende (Produto, Serviço). Só cria duas colunas; idempotente.
-- As duas nascem marcadas: nada muda na tela de quem já usa. Nenhum INSERT, UPDATE ou DELETE.
-- Rodar ANTES de publicar: o sistema novo lê estas colunas.
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "vende_produto" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "vende_servico" BOOLEAN NOT NULL DEFAULT true;
