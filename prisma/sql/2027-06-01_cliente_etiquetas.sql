-- Etiquetas do cliente, como no Field (Geral › Adicionar etiquetas): marcas livres para agrupar e filtrar clientes.
-- Só aditivo e idempotente: uma coluna de texto[] com padrão vazio e o índice GIN do filtro da lista (?etiqueta=).
BEGIN;

ALTER TABLE "clientes" ADD COLUMN IF NOT EXISTS "etiquetas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "clientes_etiquetas_idx" ON "clientes" USING GIN ("etiquetas");

COMMIT;
