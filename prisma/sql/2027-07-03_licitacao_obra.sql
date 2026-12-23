-- Licitações: a obra que nasce da licitação ganha (vinculada na aba Execução, como o contrato).
-- Só aditivo e idempotente. Sem chave estrangeira: lido sempre filtrado pela empresa; a obra excluída some da ficha.
ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS projeto_id TEXT;
