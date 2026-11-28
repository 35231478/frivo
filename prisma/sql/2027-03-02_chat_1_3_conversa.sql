-- CHAT-1.3: o nome e a imagem da conversa do técnico com o escritório, por empresa (Equipes › App do colaborador).
--
--   1. "empresas"."chat_nome" (coluna nova, opcional): o nome da conversa. Nulo = "Escritório" (como hoje).
--   2. "empresas"."chat_imagem" (coluna nova, opcional): a imagem da conversa, pequena (recortada e reduzida no
--      navegador: até 256 px, poucos KB), ao lado da logo. Nula = a logo da empresa (sem logo, o ícone de sempre).
--
-- Aditivo e idempotente (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas colunas novas, sem valor
-- padrão e sem índice. Nada existente é removido nem alterado: empresa sem configuração fica exatamente como hoje.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-02_chat_1_3_conversa.sql

BEGIN;

ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "chat_nome" TEXT;
ALTER TABLE "empresas" ADD COLUMN IF NOT EXISTS "chat_imagem" TEXT;

COMMIT;
