-- TESTE DA EMISSÃO DO INTER PELA TELA (docs/financeiro/boleto-inter-teste-e-chaves.md).
--
--   "inter_testes_emissao" (tabela nova, vazia): um teste por linha, com os passos, os códigos dos boletos de teste e o
--   resultado (PODE, NAO_PODE ou SEM_CONCLUSAO). Nenhum segredo, nenhuma conta a receber.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhuma tabela existente muda.
-- Nenhum INSERT, UPDATE ou DELETE. Nenhuma chave é ligada aqui. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-13_inter_teste_emissao.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "inter_testes_emissao" (
  "id"            TEXT         NOT NULL,
  "empresa_id"    TEXT         NOT NULL,
  "situacao"      VARCHAR(20)  NOT NULL DEFAULT 'EM_ANDAMENTO',
  "veredito"      VARCHAR(20),
  "dados"         JSONB        NOT NULL,
  "ate"           TIMESTAMP(3),
  "usuario_id"    TEXT,
  "usuario_nome"  TEXT,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "concluido_em"  TIMESTAMP(3),
  CONSTRAINT "inter_testes_emissao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "inter_testes_emissao_empresa_id_criado_em_idx" ON "inter_testes_emissao"("empresa_id", "criado_em");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inter_testes_emissao_empresa_id_fkey' AND conrelid = '"inter_testes_emissao"'::regclass) THEN
    ALTER TABLE "inter_testes_emissao" ADD CONSTRAINT "inter_testes_emissao_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;

-- Conferência (só leitura): vazia logo depois de rodar.
-- SELECT count(*) FROM "inter_testes_emissao";
