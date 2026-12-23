-- Tela única (22/12): CPF/CNPJ do cliente deixa de ser obrigatório no cadastro.
-- O documento passa a ser pedido só na hora de emitir a nota ou o boleto.
--
-- O que faz: tira a trava NOT NULL de "clientes"."cpf_cnpj". Só isso.
-- NAO apaga, NAO renomeia, NAO muda o tipo da coluna e NAO altera nenhuma linha.
-- O índice único (cpf_cnpj, empresa_id) continua: o Postgres aceita vários NULL nele, então vários
-- clientes sem documento convivem, e o mesmo CPF/CNPJ continua sem se repetir na empresa.
-- Idempotente: rodar de novo não muda nada.
--
-- Conferir antes (só leitura): quantos clientes existem e nenhum está sem documento hoje
--   SELECT count(*) AS clientes, count(*) FILTER (WHERE cpf_cnpj IS NULL) AS sem_documento FROM "clientes";

ALTER TABLE "clientes" ALTER COLUMN "cpf_cnpj" DROP NOT NULL;
