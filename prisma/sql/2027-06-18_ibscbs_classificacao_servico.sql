-- Reforma tributária (IBS/CBS na NFS-e): a classificação tributária do serviço (cClassTrib e cIndOp, NT 009 da
-- NFS-e Nacional) e o padrão da empresa, para não ajustar serviço por serviço.
-- Só ADICIONA colunas opcionais: vazio no serviço = usa o padrão da empresa; nada que já existe muda.
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "ibscbs_class_trib" VARCHAR(6);
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "ibscbs_ind_op" VARCHAR(6);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "ibscbs_class_trib_padrao" VARCHAR(6);
ALTER TABLE "empresa_fiscal" ADD COLUMN IF NOT EXISTS "ibscbs_ind_op_padrao" VARCHAR(6);
