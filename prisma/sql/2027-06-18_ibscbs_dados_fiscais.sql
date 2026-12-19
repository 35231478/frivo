-- Reforma tributária (IBS/CBS na NFS-e): os dois dados da empresa do Simples Nacional pedidos pela
-- NT 009 da NFS-e Nacional (regApIBSCBSSN e cAtvSN), em Configurações › Dados fiscais.
-- Só ADICIONA duas colunas opcionais em "empresa_fiscal": nada que já existe muda, e a emissão de hoje segue igual.
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "ibscbs_regime_regular" BOOLEAN;
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "codigo_atividade_sn" VARCHAR(2);
