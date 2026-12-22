-- Relatórios, item 3 (Edione, 21/12): DRE configurável. Cada empresa liga a categoria (ou o grupo do plano) a uma
-- linha da DRE. A coluna nova começa vazia em todas as categorias: vazio = automático, a regra de hoje (a seção sai do
-- código do grupo). Nada muda na DRE de ninguém até alguém escolher uma linha na tela.
-- Aditivo e idempotente: pode rodar mais de uma vez. Nenhum dado é alterado.
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "linha_dre" VARCHAR(30);
