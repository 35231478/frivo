-- Formação de preço com os custos da empresa. Aditivo e idempotente: só cria 4 colunas, vazias, sem preencher nada em
-- empresa nenhuma e sem mexer em preço cadastrado. Aplicar ANTES de publicar o código.
--  custo_hora: custo de uma hora de uma pessoa da equipe. Vazio = o médio do Custo de pessoal, como hoje.
--  km_visita: km médio de uma visita, ida e volta. Com o custo por km, dá o deslocamento.
--  custo_informado: custo do produto digitado no cadastro. Só vale sem custo médio do estoque e sem nota de compra.
--  visitas_previstas: visitas para uma unidade do serviço. Vazio = 1; zero = deslocamento fora do preço.
ALTER TABLE "orcamento_preco_custo" ADD COLUMN IF NOT EXISTS "custo_hora" DECIMAL(10,2);
ALTER TABLE "orcamento_preco_custo" ADD COLUMN IF NOT EXISTS "km_visita" DECIMAL(8,2);
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "custo_informado" DECIMAL(12,4);
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "visitas_previstas" DECIMAL(6,2);
