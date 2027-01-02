-- Aplicar ANTES de publicar o código.
-- Aprovação da fatura e do relatório da OS pelo link: guarda o endereço de rede e o navegador de quem aprovou, como o
-- orçamento, o aceite da OS e o PMOC já guardam. Só cria colunas vazias: nenhum dado existente muda. O que já foi
-- aprovado continua sem essa informação. Pode rodar mais de uma vez.
ALTER TABLE "medicoes" ADD COLUMN IF NOT EXISTS "aprovado_ip" TEXT;
ALTER TABLE "medicoes" ADD COLUMN IF NOT EXISTS "aprovado_user_agent" TEXT;
ALTER TABLE "relatorios_os" ADD COLUMN IF NOT EXISTS "aprovado_ip" TEXT;
ALTER TABLE "relatorios_os" ADD COLUMN IF NOT EXISTS "aprovado_user_agent" TEXT;
