-- MEMÓRIA DA EMPRESA (Frivo IA): as regras que a empresa confirmou e as correções que levam à pergunta. Entram:
--
--   tabela "ia_memoria"            uma linha por regra (Configurações › Memória da empresa):
--     "tipo"            cliente, produto, equipe, vencimento, forma_pagamento (lib/ia/memoria.ts)
--     "gatilho"         o nome dito, já normalizado; "cliente:<id>"; ou "todos"
--     "dito"            o nome como a pessoa disse (só cliente e produto)
--     "valor"           o cadastro escolhido, "dias:30", "dia:10" ou a forma de pagamento
--     "situacao"        ATIVA (alguém respondeu Sim) ou RECUSADA (Não)
--     "confirmado_por", "confirmado_em", "usos", "ultimo_uso_*"
--   tabela "ia_memoria_correcoes"  uma linha por correção feita no cartão, para contar as três seguidas da mesma pessoa.
--
-- Nunca guarda preço, senha nem dado bancário: o CHECK do tipo fecha a lista também no banco.
-- Enquanto as tabelas não existirem, a Frivo IA não aprende, não pergunta e responde como antes; nada quebra.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS e as constraints criadas
-- uma vez. Nenhum INSERT, UPDATE ou DELETE; nenhum dado existente é lido ou alterado.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-26_ia_memoria.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "ia_memoria" (
  "id"                TEXT         NOT NULL,
  "empresa_id"        TEXT         NOT NULL,
  "tipo"              TEXT         NOT NULL,
  "gatilho"           TEXT         NOT NULL,
  "dito"              TEXT,
  "cliente_id"        TEXT,
  "valor"             TEXT         NOT NULL,
  "situacao"          TEXT         NOT NULL,
  "confirmado_por"    TEXT         NOT NULL,
  "confirmado_em"     TIMESTAMP(3) NOT NULL,
  "usos"              INTEGER      NOT NULL DEFAULT 0,
  "ultimo_uso_em"     TIMESTAMP(3),
  "ultimo_uso_rotulo" TEXT,
  "ultimo_uso_href"   TEXT,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ia_memoria_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ia_memoria_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ia_memoria_empresa_id_tipo_gatilho_idx" ON "ia_memoria" ("empresa_id", "tipo", "gatilho");
-- Uma regra ativa por nome dito ou por cliente
CREATE UNIQUE INDEX IF NOT EXISTS "ia_memoria_ativa_key" ON "ia_memoria" ("empresa_id", "tipo", "gatilho") WHERE "situacao" = 'ATIVA';

CREATE TABLE IF NOT EXISTS "ia_memoria_correcoes" (
  "id"         TEXT         NOT NULL,
  "empresa_id" TEXT         NOT NULL,
  "usuario_id" TEXT         NOT NULL,
  "tipo"       TEXT         NOT NULL,
  "gatilho"    TEXT         NOT NULL,
  "dito"       TEXT,
  "cliente_id" TEXT,
  "valor"      TEXT         NOT NULL,
  "ref"        TEXT,
  "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ia_memoria_correcoes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ia_memoria_correcoes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ia_memoria_correcoes_empresa_id_usuario_id_tipo_criado_em_idx" ON "ia_memoria_correcoes" ("empresa_id", "usuario_id", "tipo", "criado_em");
CREATE UNIQUE INDEX IF NOT EXISTS "ia_memoria_correcoes_empresa_id_ref_tipo_gatilho_key" ON "ia_memoria_correcoes" ("empresa_id", "ref", "tipo", "gatilho");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ia_memoria_tipo_situacao' AND conrelid = '"ia_memoria"'::regclass) THEN
    ALTER TABLE "ia_memoria" ADD CONSTRAINT "ia_memoria_tipo_situacao" CHECK (
      "tipo" IN ('cliente', 'produto', 'equipe', 'vencimento', 'forma_pagamento') AND "situacao" IN ('ATIVA', 'RECUSADA')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ia_memoria_correcoes_tipo' AND conrelid = '"ia_memoria_correcoes"'::regclass) THEN
    ALTER TABLE "ia_memoria_correcoes" ADD CONSTRAINT "ia_memoria_correcoes_tipo" CHECK (
      "tipo" IN ('cliente', 'produto', 'equipe', 'vencimento', 'forma_pagamento')
    );
  END IF;
END $$;

COMMIT;
