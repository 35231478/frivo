-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- IMPORTAÇÕES (21/12, paridade com o Conta Azul) — a fila única dos documentos de despesa
--
-- Cada arquivo que chega (enviado na tela; depois, pelo e-mail de entrada e pelo WhatsApp) vira uma linha
-- da fila: o arquivo, a leitura (o mesmo "Ler documento" da Nova despesa) e a situação — Pendente,
-- Lançado (virou conta a pagar) ou Descartado. O mesmo arquivo (mesmo sha256) não entra duas vezes na
-- mesma empresa.
--
-- Aditivo e idempotente: duas tabelas novas (a fila, com CHECK na origem e na situação, e a caixa de e-mail de
-- entrada de cada empresa). Nenhum UPDATE, nenhum
-- DELETE e nenhuma coluna nova nas tabelas que já existem. Rodar de novo não muda nada.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_importacoes_fila.sql
--
-- Para desfazer: DROP TABLE "importacoes_caixas_email"; DROP TABLE "documentos_importados";
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

CREATE TABLE IF NOT EXISTS "documentos_importados" (
  "id"                TEXT         NOT NULL,
  "empresa_id"        TEXT         NOT NULL,
  -- De onde veio: UPLOAD (a tela), EMAIL ou WHATSAPP
  "origem"            TEXT         NOT NULL DEFAULT 'UPLOAD',
  -- Quem mandou (o e-mail ou o telefone), quando veio por e-mail ou WhatsApp
  "remetente"         TEXT,
  "nome"              TEXT         NOT NULL,
  -- MIME decidido pelos bytes (application/pdf, image/*, application/xml)
  "tipo"              TEXT         NOT NULL,
  "tamanho"           INTEGER      NOT NULL,
  -- O arquivo no banco só quando o armazenamento falhou ou está desligado (arquivo_pendente); senão, vazio
  "conteudo"          TEXT         NOT NULL DEFAULT '',
  "chave_arquivo"     TEXT,
  "sha256"            TEXT         NOT NULL,
  "arquivo_pendente"  BOOLEAN      NOT NULL DEFAULT false,
  -- PENDENTE, LANCADO ou DESCARTADO
  "situacao"          TEXT         NOT NULL DEFAULT 'PENDENTE',
  -- A leitura (fornecedor, valor, vencimento, chave da NF-e…); vazia quando não deu para ler
  "leitura"           JSONB,
  "leitura_erro"      TEXT,
  "lido_em"           TIMESTAMP(3),
  "conta_pagar_id"    TEXT,
  "criado_por_id"     TEXT,
  "criado_em"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvido_em"      TIMESTAMP(3),
  "resolvido_por_id"  TEXT,
  CONSTRAINT "documentos_importados_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "documentos_importados_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_resolvido_por_id_fkey" FOREIGN KEY ("resolvido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "documentos_importados_origem_check" CHECK ("origem" IN ('UPLOAD', 'EMAIL', 'WHATSAPP')),
  CONSTRAINT "documentos_importados_situacao_check" CHECK ("situacao" IN ('PENDENTE', 'LANCADO', 'DESCARTADO'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "documentos_importados_empresa_id_sha256_key" ON "documentos_importados" ("empresa_id", "sha256");
CREATE INDEX IF NOT EXISTS "documentos_importados_empresa_id_situacao_criado_em_idx" ON "documentos_importados" ("empresa_id", "situacao", "criado_em");
CREATE INDEX IF NOT EXISTS "documentos_importados_conta_pagar_id_idx" ON "documentos_importados" ("conta_pagar_id");

-- A caixa de e-mail de entrada de cada empresa: o endereço (só a parte antes do @; o domínio vem da configuração do
-- servidor), ligada ou não, os remetentes autorizados (e-mail inteiro ou @dominio) e o último e-mail recusado, para a
-- tela dizer quem tentou mandar e por que não entrou.
CREATE TABLE IF NOT EXISTS "importacoes_caixas_email" (
  "empresa_id"         TEXT         NOT NULL,
  "endereco"           TEXT         NOT NULL,
  "ativa"              BOOLEAN      NOT NULL DEFAULT true,
  "remetentes"         TEXT[]       NOT NULL DEFAULT ARRAY[]::TEXT[],
  "ultima_recusa_em"   TIMESTAMP(3),
  "ultima_recusa"      TEXT,
  "criado_em"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "importacoes_caixas_email_pkey" PRIMARY KEY ("empresa_id"),
  CONSTRAINT "importacoes_caixas_email_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "importacoes_caixas_email_endereco_key" ON "importacoes_caixas_email" ("endereco");

COMMIT;
