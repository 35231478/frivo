-- Boletos do Itaú de ponta a ponta (docs/boletos/itau/passo-a-passo.md): três colunas novas em "integracoes_bancarias".
--  - pix_no_boleto: liga o Pix no boleto do Itaú (API Pix Bolecode). Começa DESLIGADO em todas as empresas.
--  - pix_chave: a chave Pix da empresa que vai no QR do boleto (é pública: aparece no próprio QR).
--  - certificado_pedido_em: quando o Frivo pediu o certificado ao Itaú com o token temporário.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- Nenhuma tabela do Inter muda ("integracoes_inter" e os boletos emitidos continuam como estão), nenhuma linha
-- existente é alterada além de receber os valores padrão das colunas novas (desligado / vazio).

BEGIN;

ALTER TABLE "integracoes_bancarias" ADD COLUMN IF NOT EXISTS "pix_no_boleto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "integracoes_bancarias" ADD COLUMN IF NOT EXISTS "pix_chave" VARCHAR(77);
ALTER TABLE "integracoes_bancarias" ADD COLUMN IF NOT EXISTS "certificado_pedido_em" TIMESTAMP(3);

COMMIT;

-- Conferência (só leitura): as colunas existem, desligadas e vazias.
-- SELECT empresa_id, banco, ativo, pix_no_boleto, pix_chave IS NULL AS sem_chave, certificado_pedido_em FROM "integracoes_bancarias" ORDER BY empresa_id;
