-- Boleto: o Pix que o banco devolve junto com o boleto (o "copia e cola").
--
--   "contas_receber"."boleto_pix_copia_e_cola": o código Pix do boleto. O cliente paga pelo Pix ou pela
--   linha digitável, o que preferir; o banco baixa o boleto pelos dois.
--
-- Coluna sem valor: os boletos que já existem ficam sem Pix até a próxima conferência no banco, que só
-- preenche o que está vazio. Nenhum boleto é alterado.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "boleto_pix_copia_e_cola" TEXT;

COMMIT;
