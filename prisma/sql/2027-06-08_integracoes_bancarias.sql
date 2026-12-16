-- Integrações bancárias (docs/boletos/levantamento.md, PR 3): a tabela dos bancos de cobrança além do Inter (o Itaú
-- primeiro), uma linha por empresa e banco. O Inter continua em "integracoes_inter", sem mudança nenhuma.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
--
-- Tabela nova, vazia: "integracoes_bancarias". Nenhuma tabela existente muda.
-- Segredos (client_secret), certificado e chave privada são gravados cifrados pela aplicação.

BEGIN;

CREATE TABLE IF NOT EXISTS "integracoes_bancarias" (
  "id"                    TEXT         NOT NULL,
  "empresa_id"            TEXT         NOT NULL,
  "banco"                 VARCHAR(20)  NOT NULL,
  "ativo"                 BOOLEAN      NOT NULL DEFAULT false,
  "ambiente"              VARCHAR(10)  NOT NULL DEFAULT 'SANDBOX',
  "client_id"             TEXT,
  "client_secret"         TEXT,
  "certificado"           TEXT,
  "chave_privada"         TEXT,
  "agencia"               VARCHAR(10),
  "conta"                 VARCHAR(20),
  "carteira"              VARCHAR(10),
  "conta_bancaria_id"     TEXT,
  "webhook_secret"        TEXT,
  "webhook_registrado_em" TIMESTAMP(3),
  "ultimo_aviso_em"       TIMESTAMP(3),
  "ultimo_aviso_texto"    TEXT,
  "ultimo_erro"           TEXT,
  "ultimo_erro_em"        TIMESTAMP(3),
  "criado_em"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "integracoes_bancarias_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "integracoes_bancarias_conta_bancaria_id_key" ON "integracoes_bancarias"("conta_bancaria_id");
CREATE UNIQUE INDEX IF NOT EXISTS "integracoes_bancarias_empresa_id_banco_key" ON "integracoes_bancarias"("empresa_id", "banco");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integracoes_bancarias_empresa_id_fkey') THEN
    ALTER TABLE "integracoes_bancarias" ADD CONSTRAINT "integracoes_bancarias_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'integracoes_bancarias_conta_bancaria_id_fkey') THEN
    ALTER TABLE "integracoes_bancarias" ADD CONSTRAINT "integracoes_bancarias_conta_bancaria_id_fkey"
      FOREIGN KEY ("conta_bancaria_id") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura): a tabela existe e está vazia logo depois de rodar.
-- SELECT count(*) FROM "integracoes_bancarias";
