-- Agendador de relatórios (Relatórios › Agendador de relatórios).
-- SÓ ADITIVO: duas tabelas novas (agendamentos e envios), com índices e chaves. Não toca em nenhuma tabela nem dado existente.
-- Idempotente: pode rodar de novo sem erro (IF NOT EXISTS; a chave estrangeira só entra se ainda não existe).
-- Aplicar ANTES do deploy do PR do agendador.
BEGIN;

CREATE TABLE IF NOT EXISTS "agendamentos_relatorio" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "relatorios" TEXT[],
    "formato" TEXT NOT NULL DEFAULT 'PDF',
    "frequencia" TEXT NOT NULL,
    "dia_semana" INTEGER,
    "dia_mes" INTEGER,
    "destinatarios" TEXT[],
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "responsavel_id" TEXT NOT NULL,
    "responsavel_nome" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "agendamentos_relatorio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agendamento_relatorio_envios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "agendamento_id" TEXT NOT NULL,
    "periodo" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'ENVIANDO',
    "destinatarios" TEXT[],
    "arquivos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tamanho_bytes" INTEGER NOT NULL DEFAULT 0,
    "pendencias" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "erro" TEXT,
    "automatico" BOOLEAN NOT NULL DEFAULT false,
    "chave_automatica" TEXT,
    "enviado_por_id" TEXT,
    "enviado_por_nome" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluido_em" TIMESTAMP(3),
    CONSTRAINT "agendamento_relatorio_envios_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "agendamentos_relatorio_empresa_id_idx" ON "agendamentos_relatorio"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "agendamento_relatorio_envios_chave_automatica_key" ON "agendamento_relatorio_envios"("chave_automatica");
CREATE INDEX IF NOT EXISTS "agendamento_relatorio_envios_agendamento_id_criado_em_idx" ON "agendamento_relatorio_envios"("agendamento_id", "criado_em");

DO $$ BEGIN
  ALTER TABLE "agendamentos_relatorio" ADD CONSTRAINT "agendamentos_relatorio_empresa_id_fkey"
    FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "agendamento_relatorio_envios" ADD CONSTRAINT "agendamento_relatorio_envios_agendamento_id_fkey"
    FOREIGN KEY ("agendamento_id") REFERENCES "agendamentos_relatorio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
