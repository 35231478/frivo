-- Material do serviço × a quantidade do serviço: quanto UMA unidade do serviço usa de cada material da linha.
-- Só aditivo e idempotente: DUAS colunas novas, vazias. Nenhum dado existente muda.
-- Aplicar ANTES de publicar o código.
--
-- Vazia (tudo o que já está gravado, e o material avulso) = o material não acompanha a quantidade do serviço, como antes.

BEGIN;

ALTER TABLE "orcamento_materiais" ADD COLUMN IF NOT EXISTS "quantidade_por_unidade" DECIMAL(14, 6);
ALTER TABLE "os_materiais" ADD COLUMN IF NOT EXISTS "quantidade_por_unidade" DECIMAL(14, 6);

COMMIT;

-- Conferência (só leitura): as linhas antigas ficam com a coluna vazia.
-- SELECT count(*) FROM "os_materiais" WHERE "quantidade_por_unidade" IS NOT NULL;
