-- FRIVO IA: MANUAIS DA EMPRESA. O escritório envia o PDF do manual ou a tabela de códigos de erro (CSV) por marca e
-- modelo; no app, dentro do equipamento, o técnico pergunta ("E4 neste cassete") e a resposta sai SÓ do que está nos
-- manuais enviados, com o documento e a página. Entram três tabelas:
--
--   "manuais_equipamento"   o manual ou a tabela: marca, modelo (vazio = todos os modelos da marca), o arquivo (no
--                           armazenamento; no banco só se o armazenamento estiver desligado), as páginas, a situação
--                           da leitura e o custo medido da leitura pela IA (custo_usd, tokens). Da empresa (empresa_id).
--   "manuais_paginas"       o texto de cada página do PDF, como saiu do arquivo (é dele que sai cada trecho citado).
--   "manuais_codigos"       cada código de erro achado (E4, CH05...), com descrição, causa, solução e a página. Só entra
--                           código que aparece no texto da página indicada.
--
-- Nenhuma tabela que já existe muda. Nenhum dado é copiado nem alterado.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS e as chaves estrangeiras
-- criadas só se ainda não existirem. Nenhum INSERT, nenhum UPDATE, nenhum DELETE.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-03_manuais_equipamento.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "manuais_equipamento" (
  "id"               TEXT NOT NULL,
  "empresa_id"       TEXT NOT NULL,
  "marca"            VARCHAR(80) NOT NULL,
  "modelo"           VARCHAR(120),
  "tipo"             VARCHAR(20) NOT NULL,
  "nome"             VARCHAR(200) NOT NULL,
  "arquivo_nome"     VARCHAR(200) NOT NULL,
  "arquivo_tipo"     VARCHAR(100) NOT NULL,
  "arquivo_tamanho"  INTEGER NOT NULL DEFAULT 0,
  "conteudo"         TEXT NOT NULL DEFAULT '',
  "chave_arquivo"    TEXT,
  "sha256"           TEXT,
  "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
  "paginas"          INTEGER NOT NULL DEFAULT 0,
  "codigos"          INTEGER NOT NULL DEFAULT 0,
  "situacao"         VARCHAR(20) NOT NULL DEFAULT 'PRONTO',
  "modelo_ia"        VARCHAR(60),
  "tokens_entrada"   INTEGER NOT NULL DEFAULT 0,
  "tokens_saida"     INTEGER NOT NULL DEFAULT 0,
  "custo_usd"        DECIMAL(12, 6) NOT NULL DEFAULT 0,
  "criado_por_id"    TEXT,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "manuais_equipamento_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "manuais_equipamento_empresa_id_marca_idx" ON "manuais_equipamento"("empresa_id", "marca");

CREATE TABLE IF NOT EXISTS "manuais_paginas" (
  "id"         TEXT NOT NULL,
  "manual_id"  TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "pagina"     INTEGER NOT NULL,
  "texto"      TEXT NOT NULL,
  CONSTRAINT "manuais_paginas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "manuais_paginas_empresa_id_manual_id_idx" ON "manuais_paginas"("empresa_id", "manual_id");

CREATE TABLE IF NOT EXISTS "manuais_codigos" (
  "id"         TEXT NOT NULL,
  "manual_id"  TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "codigo"     VARCHAR(20) NOT NULL,
  "exibicao"   VARCHAR(30) NOT NULL,
  "descricao"  TEXT NOT NULL,
  "causa"      TEXT,
  "solucao"    TEXT,
  "pagina"     INTEGER,
  CONSTRAINT "manuais_codigos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "manuais_codigos_empresa_id_codigo_idx" ON "manuais_codigos"("empresa_id", "codigo");
CREATE INDEX IF NOT EXISTS "manuais_codigos_manual_id_idx" ON "manuais_codigos"("manual_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manuais_equipamento_empresa_id_fkey' AND conrelid = '"manuais_equipamento"'::regclass) THEN
    ALTER TABLE "manuais_equipamento" ADD CONSTRAINT "manuais_equipamento_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manuais_paginas_manual_id_fkey' AND conrelid = '"manuais_paginas"'::regclass) THEN
    ALTER TABLE "manuais_paginas" ADD CONSTRAINT "manuais_paginas_manual_id_fkey"
      FOREIGN KEY ("manual_id") REFERENCES "manuais_equipamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manuais_codigos_manual_id_fkey' AND conrelid = '"manuais_codigos"'::regclass) THEN
    ALTER TABLE "manuais_codigos" ADD CONSTRAINT "manuais_codigos_manual_id_fkey"
      FOREIGN KEY ("manual_id") REFERENCES "manuais_equipamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
