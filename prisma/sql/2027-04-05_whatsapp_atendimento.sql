-- ATENDIMENTO WHATSAPP — Fase 1, PR 1 (fundação): o número de WhatsApp de cada empresa, ligado direto à WhatsApp
-- Cloud API da Meta, e as conversas e mensagens que chegam pelo webhook.
--
--   Tabelas NOVAS (nascem vazias):
--     "whatsapp_contas"     o número da empresa (phone number id, WABA id) e os segredos CIFRADOS (token e segredo do
--                           app, AES-256-GCM em lib/crypto); o verify token do webhook fica só como hash (sha256).
--     "whatsapp_conversas"  uma por telefone e número da empresa; a ABERTA é um item da caixa de Solicitações.
--     "whatsapp_mensagens"  recebidas e enviadas; ÚNICA por (conta, wamid) — o mesmo aviso da Meta grava uma vez só.
--                           A mídia segue lib/arquivos (Blob privado), como os anexos da OS.
--   Chaves estrangeiras só NAS TABELAS NOVAS, apontando para empresas, usuarios, clientes e contatos_cliente.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e cada chave estrangeira só se
-- ainda não existe. Nenhuma tabela existente muda, nenhum UPDATE, nenhum enum, nenhum perfil, nenhum dado da
-- empresa. O módulo nasce DESLIGADO (lib/modulos/catalogo, `padraoDesligado`): sem linha em "empresa_modulos",
-- nenhuma empresa vê nada.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-05_whatsapp_atendimento.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "whatsapp_contas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "phone_number_id" TEXT NOT NULL,
    "waba_id" TEXT NOT NULL,
    "numero_exibicao" TEXT,
    "nome_verificado" TEXT,
    "token_cifrado" TEXT NOT NULL,
    "app_secret_cifrado" TEXT,
    "verify_token_hash" VARCHAR(64),
    "chave_webhook" TEXT NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ultimo_teste_em" TIMESTAMP(3),
    "ultimo_teste_ok" BOOLEAN,
    "ultimo_teste_erro" TEXT,
    "ultimo_webhook_em" TIMESTAMP(3),
    "config" JSONB NOT NULL DEFAULT '{}',
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_contas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "whatsapp_conversas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_id" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "nome_perfil" TEXT,
    "cliente_id" TEXT,
    "contato_cliente_id" TEXT,
    "situacao" TEXT NOT NULL DEFAULT 'ABERTA',
    "aberta_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "encerrada_em" TIMESTAMP(3),
    "encerrada_por_id" TEXT,
    "motivo_encerramento" TEXT,
    "atendente_id" TEXT,
    "atendente_desde" TIMESTAMP(3),
    "ultima_entrada_em" TIMESTAMP(3),
    "ultima_saida_em" TIMESTAMP(3),
    "ultima_mensagem_em" TIMESTAMP(3),
    "ultima_previa" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_conversas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "whatsapp_mensagens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_id" TEXT NOT NULL,
    "conversa_id" TEXT NOT NULL,
    "wamid" TEXT,
    "direcao" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT,
    "resposta_a_wamid" TEXT,
    "midia_id_meta" TEXT,
    "midia_mime" TEXT,
    "midia_nome" TEXT,
    "midia_tamanho" INTEGER,
    "midia_situacao" TEXT,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "erro" TEXT,
    "modelo_nome" TEXT,
    "autor_id" TEXT,
    "enviada_em" TIMESTAMP(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_mensagens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_contas_phone_number_id_key" ON "whatsapp_contas"("phone_number_id");

CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_contas_chave_webhook_key" ON "whatsapp_contas"("chave_webhook");

CREATE INDEX IF NOT EXISTS "whatsapp_contas_empresa_id_idx" ON "whatsapp_contas"("empresa_id");

CREATE INDEX IF NOT EXISTS "whatsapp_conversas_empresa_id_situacao_ultima_mensagem_em_idx" ON "whatsapp_conversas"("empresa_id", "situacao", "ultima_mensagem_em");

CREATE INDEX IF NOT EXISTS "whatsapp_conversas_empresa_id_atendente_id_idx" ON "whatsapp_conversas"("empresa_id", "atendente_id");

CREATE INDEX IF NOT EXISTS "whatsapp_conversas_cliente_id_idx" ON "whatsapp_conversas"("cliente_id");

CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_conversas_conta_id_telefone_key" ON "whatsapp_conversas"("conta_id", "telefone");

CREATE INDEX IF NOT EXISTS "whatsapp_mensagens_conversa_id_enviada_em_idx" ON "whatsapp_mensagens"("conversa_id", "enviada_em");

CREATE INDEX IF NOT EXISTS "whatsapp_mensagens_empresa_id_criado_em_idx" ON "whatsapp_mensagens"("empresa_id", "criado_em");

CREATE INDEX IF NOT EXISTS "whatsapp_mensagens_chave_arquivo_idx" ON "whatsapp_mensagens"("chave_arquivo");

CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_mensagens_conta_id_wamid_key" ON "whatsapp_mensagens"("conta_id", "wamid");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_contas_empresa_id_fkey' AND conrelid = to_regclass('"whatsapp_contas"')) THEN
    ALTER TABLE "whatsapp_contas" ADD CONSTRAINT "whatsapp_contas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_contas_criado_por_id_fkey' AND conrelid = to_regclass('"whatsapp_contas"')) THEN
    ALTER TABLE "whatsapp_contas" ADD CONSTRAINT "whatsapp_contas_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_empresa_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_conta_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "whatsapp_contas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_cliente_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_contato_cliente_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_contato_cliente_id_fkey" FOREIGN KEY ("contato_cliente_id") REFERENCES "contatos_cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_atendente_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_atendente_id_fkey" FOREIGN KEY ("atendente_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_conversas_encerrada_por_id_fkey' AND conrelid = to_regclass('"whatsapp_conversas"')) THEN
    ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "whatsapp_conversas_encerrada_por_id_fkey" FOREIGN KEY ("encerrada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_mensagens_empresa_id_fkey' AND conrelid = to_regclass('"whatsapp_mensagens"')) THEN
    ALTER TABLE "whatsapp_mensagens" ADD CONSTRAINT "whatsapp_mensagens_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_mensagens_conta_id_fkey' AND conrelid = to_regclass('"whatsapp_mensagens"')) THEN
    ALTER TABLE "whatsapp_mensagens" ADD CONSTRAINT "whatsapp_mensagens_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "whatsapp_contas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_mensagens_conversa_id_fkey' AND conrelid = to_regclass('"whatsapp_mensagens"')) THEN
    ALTER TABLE "whatsapp_mensagens" ADD CONSTRAINT "whatsapp_mensagens_conversa_id_fkey" FOREIGN KEY ("conversa_id") REFERENCES "whatsapp_conversas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_mensagens_autor_id_fkey' AND conrelid = to_regclass('"whatsapp_mensagens"')) THEN
    ALTER TABLE "whatsapp_mensagens" ADD CONSTRAINT "whatsapp_mensagens_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
