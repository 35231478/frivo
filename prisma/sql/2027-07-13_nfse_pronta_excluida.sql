-- NFS-e pronta para envio: "Excluir nota" na linha em aberto de Notas fiscais (CSV do Conta Azul, linha 425).
-- A marca fica no rascunho da nota (nfse_rascunhos). A fatura e a conta a receber não são apagadas nem canceladas.
-- Só acrescenta duas colunas vazias. Pode rodar mais de uma vez.
ALTER TABLE "nfse_rascunhos" ADD COLUMN IF NOT EXISTS "excluida_em" TIMESTAMP(3);
ALTER TABLE "nfse_rascunhos" ADD COLUMN IF NOT EXISTS "excluida_por_id" TEXT;
