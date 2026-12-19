-- Reforma tributária (IBS/CBS na NFS-e), parte 4: as alíquotas do IBS (estadual e municipal) e da CBS, em %.
--   "empresa_fiscal": as da empresa, configuráveis em Configurações › Dados fiscais (LC 214/2025, arts. 344 e 347),
--                     usadas para mostrar os valores na nota de quem apura IBS e CBS pelo regime regular.
--   "notas_fiscais":  as que valiam no envio da nota (o painel da nota emitida mostra os valores com elas).
-- ADITIVO e IDEMPOTENTE: só ADD COLUMN IF NOT EXISTS, todas opcionais; o que já existe fica vazio (sem valores de IBS/CBS).
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "ibs_aliquota_uf" DECIMAL(6,4);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "ibs_aliquota_mun" DECIMAL(6,4);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "cbs_aliquota" DECIMAL(6,4);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "ibs_aliquota_uf" DECIMAL(6,4);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "ibs_aliquota_mun" DECIMAL(6,4);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "cbs_aliquota" DECIMAL(6,4);
