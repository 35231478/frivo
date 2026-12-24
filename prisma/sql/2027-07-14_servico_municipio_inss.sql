-- Impostos por cidade no serviço, como no Conta Azul: reter o INSS nesta cidade. Só cria uma coluna; idempotente.
-- Nasce vazia (vale a cidade em ISS por município ou o serviço): nada muda para quem já usa. Nenhum INSERT, UPDATE ou DELETE.
-- Rodar ANTES de publicar: o sistema novo lê esta coluna.
ALTER TABLE "servico_municipios" ADD COLUMN IF NOT EXISTS "ret_inss" BOOLEAN;
