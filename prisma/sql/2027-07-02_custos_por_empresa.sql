-- Fase 8 — Quanto custa cada empresa (painel do dono do Frivo: Admin › Assinaturas › Custos).
-- SÓ ADITIVO: três tabelas novas, com índices.
--   custos_frivo_precos  o preço de cada item de custo (vazio = "A definir"), com a fonte do preço;
--   custos_frivo_config  uma linha só: cotação do dólar e a parte da mensalidade que dispara o aviso (vazias);
--   uso_servicos_frivo   o uso de serviço pago que antes não ficava gravado (leitura de foto por IA no cadastro
--                        de equipamento e veículo, e-mail do Frivo), uma linha por chamada que deu certo.
-- Não toca em nenhuma tabela nem dado existente. Não grava preço nenhum: o dono cadastra no painel, com a fonte.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Sem estas tabelas, o painel de custos avisa que falta o SQL e o resto do Frivo segue igual (a gravação do uso
-- falha em silêncio, sem atrapalhar quem usou o serviço).
BEGIN;

CREATE TABLE IF NOT EXISTS "custos_frivo_precos" (
    "item" TEXT NOT NULL,
    "valor" DECIMAL(14,6),
    "moeda" TEXT NOT NULL DEFAULT 'BRL',
    "fonte" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "atualizado_por" TEXT,

    CONSTRAINT "custos_frivo_precos_pkey" PRIMARY KEY ("item")
);

CREATE TABLE IF NOT EXISTS "custos_frivo_config" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "cotacao_dolar" DECIMAL(10,4),
    "limite_parte" DECIMAL(5,4),
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "atualizado_por" TEXT,

    CONSTRAINT "custos_frivo_config_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "uso_servicos_frivo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "quantidade" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "tokens_entrada" INTEGER NOT NULL DEFAULT 0,
    "tokens_saida" INTEGER NOT NULL DEFAULT 0,
    "tokens_cache_leitura" INTEGER NOT NULL DEFAULT 0,
    "tokens_cache_escrita" INTEGER NOT NULL DEFAULT 0,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "uso_servicos_frivo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "uso_servicos_frivo_empresa_id_criado_em_idx" ON "uso_servicos_frivo"("empresa_id", "criado_em");
CREATE INDEX IF NOT EXISTS "uso_servicos_frivo_item_criado_em_idx" ON "uso_servicos_frivo"("item", "criado_em");

COMMIT;
