-- Documento novo do orçamento (PDF, impressão e link do cliente).
--   empresas.registro_crea: o registro da empresa no CREA, opcional, em Dados da empresa; sai no cabeçalho do documento.
--   orcamento_anexos.equipamento_id: o equipamento da foto que veio da OS; a letra dele sai na legenda da foto.
-- Só acréscimo, sem preencher nada: o que existe fica igual. Pode rodar mais de uma vez.
BEGIN;

ALTER TABLE "empresas"
    ADD COLUMN IF NOT EXISTS "registro_crea" TEXT;
ALTER TABLE "orcamento_anexos"
    ADD COLUMN IF NOT EXISTS "equipamento_id" TEXT;

COMMIT;
