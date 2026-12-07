-- SEGUNDA RODADA, ITEM 4 (A26): CONTINUIDADE ENTRE EQUIPES NA MESMA OS.
--
--   "atividades_os" (tabela existente) ganha QUATRO colunas novas, vazias:
--     - "recado_proxima": o "Recado para a próxima equipe" (texto interno; não sai no relatório do cliente);
--     - "recado_proxima_por_id" (o usuário que escreveu) e "recado_proxima_em" (quando);
--     - "atividade_anterior_id": a atividade de que esta é a continuação (a nova já traz o resumo e o recado dela).
--       Chave estrangeira para a própria "atividades_os": apagar a anterior só esvazia a ligação (SET NULL).
--     As atividades que já existem ficam com as quatro vazias: nenhuma ganha recado nem ligação.
--
--   "atividade_equipamentos" (tabela existente) ganha UMA coluna nova, com padrão:
--     - "refazer" (padrão false): "Atender de novo (refazer)", o equipamento já atendido em outra atividade da mesma
--       OS entra de novo de propósito e conta de novo (relatório e comissão). Os vínculos que já existem ficam false.
--
--   "configuracoes" (tabela existente) ganha DUAS colunas novas, com padrão:
--     - "conversa_os_ativa" (padrão true): a "Conversa da OS" no chat (Equipes > App do colaborador);
--     - "conversa_os_dias_leitura" (padrão 30): a conversa da OS fica só para leitura depois de quantos dias da OS
--       concluída (0 = nunca fecha).
--
--   A conversa da OS usa as tabelas que já existem: as mensagens em "os_comentarios" com "canal" = 'OS' (o canal é
--   texto, sem regra no banco) e a leitura de cada pessoa em "conversa_leituras_canal" (canal 'OS', a OS no lugar da
--   pessoa da conversa). Nenhuma mensagem que já existe muda de canal.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/INDEX IF NOT EXISTS e a chave estrangeira só se
-- ainda não existe. Nenhum UPDATE, nenhum DELETE, nenhum DROP, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-23_continuidade_a26.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "recado_proxima" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "recado_proxima_por_id" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "recado_proxima_em" TIMESTAMP(3);
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "atividade_anterior_id" TEXT;

CREATE INDEX IF NOT EXISTS "atividades_os_atividade_anterior_id_idx" ON "atividades_os" ("atividade_anterior_id");

DO $$ BEGIN
  -- a chave desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividades_os_atividade_anterior_id_fkey' AND conrelid = '"atividades_os"'::regclass) THEN
    ALTER TABLE "atividades_os" ADD CONSTRAINT "atividades_os_atividade_anterior_id_fkey"
      FOREIGN KEY ("atividade_anterior_id") REFERENCES "atividades_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "refazer" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conversa_os_ativa" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conversa_os_dias_leitura" INTEGER NOT NULL DEFAULT 30;

COMMIT;
