-- Biblioteca de climatização e tempo previsto do serviço. Aditivo e idempotente: só cria 4 colunas, vazias, sem
-- preencher nada e sem criar serviço nem produto em empresa nenhuma. Aplicar ANTES de publicar o código.
--  horas_previstas e equipe_pessoas: quanto tempo o serviço leva e quantas pessoas, por unidade do serviço.
--  origem_biblioteca: de que item da biblioteca o cadastro foi importado (ex.: 'corretiva-dreno@1'). Só informa.
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "horas_previstas" DECIMAL(6,2);
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "equipe_pessoas" INTEGER;
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "origem_biblioteca" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "origem_biblioteca" TEXT;
