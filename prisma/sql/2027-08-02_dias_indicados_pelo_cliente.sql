-- Dias em que o cliente prefere ser atendido, indicados por ele ao aprovar o orçamento pelo link.
-- Só acréscimo: pode rodar mais de uma vez e nenhuma linha existente muda. Sem indicação, a lista fica vazia.
BEGIN;
ALTER TABLE "orcamentos"
    ADD COLUMN IF NOT EXISTS "dias_indicados" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "periodo_indicado" TEXT;
COMMIT;
