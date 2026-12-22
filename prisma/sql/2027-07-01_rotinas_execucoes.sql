-- Rotinas automáticas e avisos que chegam de fora (docs/rotinas/README.md).
-- SÓ ADITIVO: quatro tabelas novas e uma coluna nova em "notas_fiscais" (desligada por padrão). Não muda nenhum dado existente.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS).
-- Aplicar ANTES do deploy do PR das rotinas.
BEGIN;

CREATE TABLE IF NOT EXISTS "rotina_execucoes" (
    "id" TEXT NOT NULL,
    "rotina" VARCHAR(60) NOT NULL,
    "empresa_id" TEXT,
    "origem" VARCHAR(20) NOT NULL DEFAULT 'AGENDADA',
    "situacao" VARCHAR(20) NOT NULL,
    "iniciada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminada_em" TIMESTAMP(3),
    "duracao_ms" INTEGER,
    "resumo" JSONB,
    "erro" TEXT,
    CONSTRAINT "rotina_execucoes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "rotina_execucoes_rotina_iniciada_em_idx" ON "rotina_execucoes"("rotina", "iniciada_em");
CREATE INDEX IF NOT EXISTS "rotina_execucoes_empresa_id_iniciada_em_idx" ON "rotina_execucoes"("empresa_id", "iniciada_em");

CREATE TABLE IF NOT EXISTS "rotina_estados" (
    "rotina" VARCHAR(60) NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ultimo_ok_em" TIMESTAMP(3),
    "ultima_falha_em" TIMESTAMP(3),
    "ultimo_erro" TEXT,
    "falhas_seguidas" INTEGER NOT NULL DEFAULT 0,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rotina_estados_pkey" PRIMARY KEY ("rotina", "empresa_id")
);
CREATE INDEX IF NOT EXISTS "rotina_estados_empresa_id_ultima_falha_em_idx" ON "rotina_estados"("empresa_id", "ultima_falha_em");

CREATE TABLE IF NOT EXISTS "rotina_travas" (
    "rotina" VARCHAR(60) NOT NULL,
    "dono" VARCHAR(40) NOT NULL,
    "ate" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "rotina_travas_pkey" PRIMARY KEY ("rotina")
);

CREATE TABLE IF NOT EXISTS "rotina_marcas" (
    "id" TEXT NOT NULL,
    "rotina" VARCHAR(60) NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "chave" VARCHAR(120) NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rotina_marcas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "rotina_marcas_rotina_empresa_id_chave_key" ON "rotina_marcas"("rotina", "empresa_id", "chave");

-- NFS-e autorizada com os efeitos (medição e cobranças) ainda por gravar: a reconciliação retoma. Nasce desligada.
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "efeitos_pendentes" BOOLEAN NOT NULL DEFAULT false;

COMMIT;

-- Conferência (só leitura):
-- SELECT table_name FROM information_schema.tables WHERE table_name IN ('rotina_execucoes','rotina_estados','rotina_travas','rotina_marcas');
-- SELECT column_name, data_type, column_default FROM information_schema.columns WHERE table_name = 'notas_fiscais' AND column_name = 'efeitos_pendentes';
