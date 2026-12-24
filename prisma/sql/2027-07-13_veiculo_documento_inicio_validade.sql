-- D-36: o documento do veículo (seguro, IPVA, licenciamento) guarda o início da validade, que é a competência da conta a
-- pagar gerada. Vazio, vale o vencimento, como hoje. Só acrescenta a coluna; pode rodar mais de uma vez.
ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "data_inicio_validade" DATE;
