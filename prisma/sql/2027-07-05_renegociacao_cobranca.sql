-- Renegociar como no Conta Azul: desconto para pagamento antecipado e lembrete programado da conta nova.
-- SÓ ADITIVO: duas colunas novas, vazias, em "contas_receber". Nenhuma conta gravada muda.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Aplicar ANTES do deploy do PR.
BEGIN;

-- NULL = sem desconto combinado; em R$, para quem paga até o vencimento
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "desconto_antecipado" DECIMAL(12,2);
-- NULL = sem lembrete programado; 0 = no dia do vencimento; N = N dias antes
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "lembrete_dias_antes" INTEGER;

COMMIT;

-- Conferência (só leitura):
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'contas_receber' AND column_name IN ('desconto_antecipado','lembrete_dias_antes');
