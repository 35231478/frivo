-- CLIENTE SEM CPF/CNPJ (decisão de 22/12, como no Conta Azul): o documento deixa de ser obrigatório no cadastro do cliente.
-- Só afrouxa: nenhuma linha muda, nada é apagado, e o único (cpf_cnpj, empresa_id) continua (aceita vários nulos).
-- Idempotente. Rodar ANTES de publicar o código: sem ele, cadastrar cliente sem documento dá erro; o resto segue igual.
ALTER TABLE "clientes" ALTER COLUMN "cpf_cnpj" DROP NOT NULL;
