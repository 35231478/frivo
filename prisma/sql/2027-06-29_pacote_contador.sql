-- Acesso e contador, PR 5: o histórico do pacote mensal do contador (Configurações > Contador > Pacote mensal).
--
--   "pacotes_contador_envios"  uma linha por envio: o mês ("AAAA-MM"), a situação (ENVIANDO, ENVIADO, PARCIAL, FALHOU),
--                              os e-mails dos contadores, quantas notas e arquivos, o tamanho do ZIP, se foi como link
--                              com validade (só o hash do token), o que ficou de fora, o erro, quem enviou e quando.
--                              "automatico" e "chave_automatica" já ficam para o envio do dia escolhido (PR 6).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS e a chave estrangeira para
-- "empresas" (apagar a empresa apaga o histórico dela). Nenhum INSERT, nenhum UPDATE, nada muda nas tabelas que existem.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_pacote_contador.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "pacotes_contador_envios" (
  "id"               TEXT NOT NULL,
  "empresa_id"       TEXT NOT NULL,
  "competencia"      VARCHAR(7) NOT NULL,
  "situacao"         TEXT NOT NULL DEFAULT 'ENVIANDO',
  "destinatarios"    TEXT[],
  "notas_emitidas"   INTEGER NOT NULL DEFAULT 0,
  "notas_recebidas"  INTEGER NOT NULL DEFAULT 0,
  "arquivos"         INTEGER NOT NULL DEFAULT 0,
  "tamanho_bytes"    INTEGER NOT NULL DEFAULT 0,
  "como_link"        BOOLEAN NOT NULL DEFAULT false,
  "token_hash"       TEXT,
  "expira_em"        TIMESTAMP(3),
  "pendencias"       TEXT[] DEFAULT ARRAY[]::TEXT[],
  "erro"             TEXT,
  "automatico"       BOOLEAN NOT NULL DEFAULT false,
  "chave_automatica" TEXT,
  "enviado_por_id"   TEXT,
  "enviado_por_nome" TEXT,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "concluido_em"     TIMESTAMP(3),
  CONSTRAINT "pacotes_contador_envios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pacotes_contador_envios_token_hash_key" ON "pacotes_contador_envios"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "pacotes_contador_envios_chave_automatica_key" ON "pacotes_contador_envios"("chave_automatica");
CREATE INDEX IF NOT EXISTS "pacotes_contador_envios_empresa_id_criado_em_idx" ON "pacotes_contador_envios"("empresa_id", "criado_em");

DO $$ BEGIN
  ALTER TABLE "pacotes_contador_envios" ADD CONSTRAINT "pacotes_contador_envios_empresa_id_fkey"
    FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMIT;
