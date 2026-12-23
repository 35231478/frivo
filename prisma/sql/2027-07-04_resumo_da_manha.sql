-- Frivo IA, Fase 9: o RESUMO DA MANHÃ do gestor (ontem, hoje, dinheiro, risco e 3 ações, em até 8 linhas).
--
-- Só aditivo e idempotente: cria duas tabelas novas e os índices. Não toca em tabela nem dado existente; pode rodar
-- de novo (IF NOT EXISTS). Sem este SQL, a tela avisa que falta aplicar e nenhum resumo sai; o resto segue igual.
--
--  - resumo_manha_config: a escolha de cada pessoa. Desligado por padrão: só existe linha depois que a pessoa salva.
--    canal = 'email' ou 'whatsapp'; hora = a hora de Brasília (5 a 9) a partir da qual o resumo sai.
--  - resumo_manha_envios: um por pessoa e dia (a chave única segura o cron que roda mais de uma vez). Guarda as linhas
--    que saíram, a situação (ENVIADO, FALHOU ou SIMULADO) e o motivo da falha.

BEGIN;

CREATE TABLE IF NOT EXISTS "resumo_manha_config" (
    "usuario_id"    TEXT NOT NULL,
    "empresa_id"    TEXT NOT NULL,
    "ativo"         BOOLEAN NOT NULL DEFAULT false,
    "canal"         TEXT NOT NULL DEFAULT 'email',
    "hora"          INTEGER NOT NULL DEFAULT 7,
    "telefone"      TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "resumo_manha_config_pkey" PRIMARY KEY ("usuario_id")
);

CREATE INDEX IF NOT EXISTS "resumo_manha_config_empresa_id_idx" ON "resumo_manha_config"("empresa_id");
CREATE INDEX IF NOT EXISTS "resumo_manha_config_ativo_hora_idx" ON "resumo_manha_config"("ativo", "hora");

CREATE TABLE IF NOT EXISTS "resumo_manha_envios" (
    "id"         TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "dia"        DATE NOT NULL,
    "canal"      TEXT NOT NULL,
    "situacao"   TEXT NOT NULL,
    "linhas"     TEXT NOT NULL,
    "erro"       TEXT,
    "criado_em"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "resumo_manha_envios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "resumo_manha_envios_usuario_id_dia_key" ON "resumo_manha_envios"("usuario_id", "dia");
CREATE INDEX IF NOT EXISTS "resumo_manha_envios_empresa_id_criado_em_idx" ON "resumo_manha_envios"("empresa_id", "criado_em");

COMMIT;
