-- Cadastros como no Conta Azul (docs/varredura/diferencas-cadastros.csv). Só cria colunas e um índice; idempotente.
-- Rodar ANTES de publicar: o sistema novo lê estas colunas.

-- Centro de custo com código (opcional), único na empresa
ALTER TABLE "centros_custo" ADD COLUMN IF NOT EXISTS "codigo" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "centros_custo_empresa_id_codigo_key" ON "centros_custo" ("empresa_id", "codigo");

-- Dados da empresa: data de fundação (a da Receita, preenchida pelo Buscar dados do CNPJ)
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "data_fundacao" DATE;

-- Produto: estoque máximo (opcional). A sugestão de compra completa até ele
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "estoque_maximo" INTEGER;

-- Tabela de preço: regra de ajuste em reais (com sinal: -10 = R$ 10,00 a menos). Nula = percentual ou sem regra
ALTER TABLE "tabelas_preco" ADD COLUMN IF NOT EXISTS "regra_valor" DECIMAL(10, 2);
