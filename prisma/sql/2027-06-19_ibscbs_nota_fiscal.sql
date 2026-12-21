-- Reforma tributária (IBS/CBS na NFS-e): a classificação do IBS/CBS que foi em cada nota emitida (cClassTrib e cIndOp,
-- NT 009 da NFS-e Nacional). Só ADICIONA colunas opcionais: as notas que já existem ficam vazias (foram sem o grupo).
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "ibscbs_class_trib" VARCHAR(6);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "ibscbs_ind_op" VARCHAR(6);
