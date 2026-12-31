-- Boleto do Itaú com Pix: o txid que o banco devolve na emissão.
--
--   "contas_receber"."boleto_txid": o identificador do Pix do boleto. Só fica guardado: quando o aviso do Pix do Itaú
--   for ligado, é por ele que o pagamento encontra a conta.
--
-- Coluna vazia: nenhum boleto que já existe é alterado. O boleto do Inter não usa.
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): UMA coluna nova.
-- Rodar ANTES do merge: sem a coluna, as telas de contas a receber dão erro.
BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "boleto_txid" VARCHAR(35);

COMMIT;
