-- Conciliação, linha 227 da auditoria do Conta Azul: a entrada do banco vira receita SEM cliente (rendimento, estorno do
-- banco, depósito sem identificação), como a despesa sem fornecedor já funciona.
--
-- Só afrouxa: contas_receber.cliente_id deixa de ser obrigatório. Nenhum dado muda, nada é apagado e as receitas de hoje
-- seguem com o cliente delas. Pode rodar de novo. Sem este SQL, o resto da conciliação funciona e a entrada sem cliente
-- volta com o aviso "Escolha o cliente."

BEGIN;

ALTER TABLE "contas_receber" ALTER COLUMN "cliente_id" DROP NOT NULL;

COMMIT;
