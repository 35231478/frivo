-- Itaú (docs/boletos/itau/README.md, PR 4): o nosso número da carteira 109 é gerado pela empresa, crescente e sem
-- repetir. Uma coluna nova em "integracoes_bancarias" guarda o próximo número de cada empresa; a emissão sobe o número
-- dentro do próprio UPDATE (trava da linha), então duas emissões ao mesmo tempo nunca pegam o mesmo.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- Nenhuma tabela do Inter muda ("integracoes_inter" e os boletos emitidos continuam como estão).

BEGIN;

ALTER TABLE "integracoes_bancarias" ADD COLUMN IF NOT EXISTS "nosso_numero_proximo" BIGINT NOT NULL DEFAULT 1;

COMMIT;

-- Conferência (só leitura): a coluna existe, com 1 nas integrações já salvas.
-- SELECT empresa_id, banco, nosso_numero_proximo FROM "integracoes_bancarias" ORDER BY empresa_id;
