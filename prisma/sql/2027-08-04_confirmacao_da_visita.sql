-- Confirmação da visita: o pedido ao cliente (e-mail ou WhatsApp) e a resposta dele, pelo link ou por telefone.
--   Uma linha por visita, dia e hora. O índice único é a trava contra o envio dobrado.
--   dias_indicados e periodo_indicado: os dias de preferência de quem pediu outro dia. Nada remarca sozinho.
-- Só acréscimo: uma tabela nova e vazia. Nenhuma visita muda. Pode rodar mais de uma vez.
BEGIN;

CREATE TABLE IF NOT EXISTS "atividade_confirmacoes" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "atividade_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "data_agendada" TIMESTAMP(3) NOT NULL,
    "sem_horario" BOOLEAN NOT NULL DEFAULT false,
    "canal" TEXT,
    "enviada_para" TEXT,
    "enviada_em" TIMESTAMP(3),
    "pedida_por_id" TEXT,
    "resposta" TEXT,
    "respondida_em" TIMESTAMP(3),
    "origem" TEXT,
    "registrada_por_id" TEXT,
    "dias_indicados" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "periodo_indicado" TEXT,
    "encerrada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "atividade_confirmacoes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "atividade_confirmacoes_atividade_id_fkey" FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "atividade_confirmacoes_token_key" ON "atividade_confirmacoes" ("token");
CREATE UNIQUE INDEX IF NOT EXISTS "atividade_confirmacoes_atividade_id_data_agendada_sem_horar_key" ON "atividade_confirmacoes" ("atividade_id", "data_agendada", "sem_horario");
CREATE INDEX IF NOT EXISTS "atividade_confirmacoes_empresa_id_data_agendada_idx" ON "atividade_confirmacoes" ("empresa_id", "data_agendada");

COMMIT;
