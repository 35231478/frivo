-- Assinatura do Frivo pelo Asaas (planos, teste grátis, faturas e avisos do Asaas).
-- SÓ ADITIVO: sete tabelas novas (planos_frivo, assinaturas_frivo, cobrancas_frivo, avisos_asaas, cupons_frivo,
-- cupons_frivo_usos, assinaturas_frivo_eventos), com índices e chaves.
-- Não toca em nenhuma tabela nem dado existente: empresa sem linha em assinaturas_frivo segue como hoje (uso livre).
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS; a chave estrangeira só entra se ainda não existe).
-- Os valores iniciais dos 2 planos (aprovados pelo Edione) entram no fim, só se a posição do plano ainda estiver vazia:
-- depois, tudo se muda no painel do dono do Frivo (Admin › Assinaturas), sem SQL. Rodar de novo não sobrescreve nada.
-- Aplicar ANTES do deploy do PR da assinatura.
BEGIN;

CREATE TABLE IF NOT EXISTS "planos_frivo" (
    "id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "valor_centavos" INTEGER,
    "dias_teste" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "descricao" TEXT,
    "limite_tecnicos" INTEGER,
    "limite_usuarios_escritorio" INTEGER,
    "frivo_ia" BOOLEAN NOT NULL DEFAULT false,
    "licitacoes" BOOLEAN NOT NULL DEFAULT false,
    "limite_ia_teste" INTEGER,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "planos_frivo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "assinaturas_frivo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "plano_id" TEXT,
    "situacao" TEXT NOT NULL DEFAULT 'TESTE',
    "teste_ate" TIMESTAMP(3),
    "forma_pagamento" TEXT,
    "valor_centavos" INTEGER,
    "asaas_cliente_id" TEXT,
    "asaas_assinatura_id" TEXT,
    "assinando_em" TIMESTAMP(3),
    "primeiro_pagamento_em" TIMESTAMP(3),
    "avisos_teste" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "cupom_id" TEXT,
    "valor_cheio_centavos" INTEGER,
    "desconto_ate" DATE,
    "desconto_avisado_em" TIMESTAMP(3),
    "desconto_encerrado_em" TIMESTAMP(3),
    "teste_desde" DATE,
    "preco_garantido_ate" DATE,
    "reajuste_centavos" INTEGER,
    "reajuste_em" DATE,
    "reajuste_avisado_em" TIMESTAMP(3),
    "reajuste_aplicado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assinaturas_frivo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cobrancas_frivo" (
    "id" TEXT NOT NULL,
    "assinatura_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "asaas_cobranca_id" TEXT NOT NULL,
    "valor_centavos" INTEGER NOT NULL,
    "vencimento" DATE NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'PENDENTE',
    "forma" TEXT,
    "link_pagamento" TEXT,
    "paga_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cobrancas_frivo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "avisos_asaas" (
    "id" TEXT NOT NULL,
    "evento_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "asaas_cobranca_id" TEXT,
    "resultado" TEXT,
    "recebido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processado_em" TIMESTAMP(3),

    CONSTRAINT "avisos_asaas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cupons_frivo" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "dias_teste" INTEGER,
    "tipo_desconto" TEXT,
    "valor_desconto" INTEGER,
    "meses" INTEGER,
    "plano_id" TEXT,
    "valido_ate" DATE,
    "limite_usos" INTEGER,
    "usos" INTEGER NOT NULL DEFAULT 0,
    "primeira_contratacao" BOOLEAN NOT NULL DEFAULT true,
    "pausado" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cupons_frivo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cupons_frivo_usos" (
    "id" TEXT NOT NULL,
    "cupom_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "dias_teste" INTEGER,
    "tipo_desconto" TEXT,
    "valor_desconto" INTEGER,
    "meses" INTEGER,
    "plano_id" TEXT,
    "preco_travado_centavos" INTEGER,
    "origem" TEXT NOT NULL DEFAULT 'EMPRESA',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cupons_frivo_usos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "assinaturas_frivo_eventos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "autor_nome" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assinaturas_frivo_eventos_pkey" PRIMARY KEY ("id")
);

-- Quem rodou uma versão anterior deste arquivo (ex.: a base de QA) ganha só as colunas que faltam: nada muda de tipo
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "descricao" TEXT;
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "limite_tecnicos" INTEGER;
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "limite_usuarios_escritorio" INTEGER;
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "frivo_ia" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "licitacoes" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "planos_frivo" ADD COLUMN IF NOT EXISTS "limite_ia_teste" INTEGER;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "avisos_teste" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "cupom_id" TEXT;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "valor_cheio_centavos" INTEGER;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "desconto_ate" DATE;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "desconto_avisado_em" TIMESTAMP(3);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "desconto_encerrado_em" TIMESTAMP(3);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "teste_desde" DATE;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "preco_garantido_ate" DATE;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "reajuste_centavos" INTEGER;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "reajuste_em" DATE;
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "reajuste_avisado_em" TIMESTAMP(3);
ALTER TABLE "assinaturas_frivo" ADD COLUMN IF NOT EXISTS "reajuste_aplicado_em" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "planos_frivo_ordem_key" ON "planos_frivo"("ordem");

CREATE UNIQUE INDEX IF NOT EXISTS "assinaturas_frivo_empresa_id_key" ON "assinaturas_frivo"("empresa_id");

CREATE UNIQUE INDEX IF NOT EXISTS "assinaturas_frivo_asaas_assinatura_id_key" ON "assinaturas_frivo"("asaas_assinatura_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cobrancas_frivo_asaas_cobranca_id_key" ON "cobrancas_frivo"("asaas_cobranca_id");

CREATE INDEX IF NOT EXISTS "cobrancas_frivo_assinatura_id_vencimento_idx" ON "cobrancas_frivo"("assinatura_id", "vencimento");

CREATE INDEX IF NOT EXISTS "cobrancas_frivo_empresa_id_idx" ON "cobrancas_frivo"("empresa_id");

CREATE UNIQUE INDEX IF NOT EXISTS "avisos_asaas_evento_id_key" ON "avisos_asaas"("evento_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cupons_frivo_codigo_key" ON "cupons_frivo"("codigo");

CREATE INDEX IF NOT EXISTS "cupons_frivo_usos_empresa_id_idx" ON "cupons_frivo_usos"("empresa_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cupons_frivo_usos_cupom_id_cnpj_key" ON "cupons_frivo_usos"("cupom_id", "cnpj");

CREATE INDEX IF NOT EXISTS "assinaturas_frivo_eventos_empresa_id_criado_em_idx" ON "assinaturas_frivo_eventos"("empresa_id", "criado_em");

DO $$ BEGIN
  ALTER TABLE "assinaturas_frivo" ADD CONSTRAINT "assinaturas_frivo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "assinaturas_frivo" ADD CONSTRAINT "assinaturas_frivo_plano_id_fkey" FOREIGN KEY ("plano_id") REFERENCES "planos_frivo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "assinaturas_frivo" ADD CONSTRAINT "assinaturas_frivo_cupom_id_fkey" FOREIGN KEY ("cupom_id") REFERENCES "cupons_frivo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cupons_frivo" ADD CONSTRAINT "cupons_frivo_plano_id_fkey" FOREIGN KEY ("plano_id") REFERENCES "planos_frivo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- O uso guarda o histórico de quem usou: o cupom com uso não se apaga (RESTRICT); a empresa apagada leva os usos dela
DO $$ BEGIN
  ALTER TABLE "cupons_frivo_usos" ADD CONSTRAINT "cupons_frivo_usos_cupom_id_fkey" FOREIGN KEY ("cupom_id") REFERENCES "cupons_frivo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cupons_frivo_usos" ADD CONSTRAINT "cupons_frivo_usos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "assinaturas_frivo_eventos" ADD CONSTRAINT "assinaturas_frivo_eventos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "cobrancas_frivo" ADD CONSTRAINT "cobrancas_frivo_assinatura_id_fkey" FOREIGN KEY ("assinatura_id") REFERENCES "assinaturas_frivo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Valores iniciais dos planos (base aprovada pelo Edione). Usuários de escritório do Completo: ilimitados (vazio, decisão
-- do Edione em 22/12). O limite de uso da IA no teste fica vazio (ilimitado) até ser preenchido no painel.
-- Nenhum cupom entra por aqui: o FUNDADOR é só um exemplo da base local (prisma/seed.ts); em produção, o dono cria no painel.
INSERT INTO "planos_frivo" ("id", "ordem", "nome", "valor_centavos", "dias_teste", "ativo", "descricao", "limite_tecnicos", "limite_usuarios_escritorio", "frivo_ia", "licitacoes", "limite_ia_teste", "atualizado_em")
VALUES
    ('plano_frivo_essencial', 1, 'Essencial', 39700, 0, true, 'Operacional e financeiro completos, PMOC, portal do cliente e app do colaborador.', 5, 3, false, false, NULL, CURRENT_TIMESTAMP),
    ('plano_frivo_completo', 2, 'Completo', 69700, 30, true, 'Tudo do Essencial, mais a Frivo IA e o módulo de Licitações.', 15, NULL, true, true, NULL, CURRENT_TIMESTAMP)
ON CONFLICT ("ordem") DO NOTHING;

COMMIT;
