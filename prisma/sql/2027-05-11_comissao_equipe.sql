-- QA-59 (decisão do Edione): a comissão do técnico se divide entre QUEM PARTICIPOU da execução, pela regra configurada,
-- com ou sem login. Sozinho, 100% dele; em equipe, todos os participantes registrados na atividade entram na divisão;
-- quem tem regra zero não leva parte e a parte dele vai para os outros (a soma fecha com o total).
--
-- O que faz:
--  1. "comissoes"."tecnico_id" (TEXT, aceita vazio): o colaborador que recebe a comissão do técnico. É o que põe a
--     comissão de quem não tem login na folha e no relatório no nome dele (a comissão dele nasce sem usuário).
--  2. "configuracoes"."comissao_equipe_desde" (TIMESTAMP, aceita vazio, padrão = agora): a divisão nova vale para o
--     serviço feito a partir deste instante. Ao rodar este arquivo, as empresas que já existem ficam com a hora em que
--     ele rodou: o serviço feito antes continua com a conta de antes (NADA do passado é recalculado). Empresa nova
--     nasce com a hora em que foi criada.
--
-- Aditivo: só ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS. Nenhum UPDATE, nenhum DELETE. Rodar de novo não
-- muda nada (a coluna que já existe não é tocada, então a data de corte não anda).
--
-- Conferência DEPOIS:
--   SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
--    WHERE (table_name, column_name) IN (('comissoes', 'tecnico_id'), ('configuracoes', 'comissao_equipe_desde'));
--   -- comissoes.tecnico_id: text | YES | (vazio)
--   -- configuracoes.comissao_equipe_desde: timestamp without time zone | YES | CURRENT_TIMESTAMP
--   SELECT count(*) FROM configuracoes WHERE comissao_equipe_desde IS NULL;   -- 0
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-11_comissao_equipe.sql

ALTER TABLE "comissoes" ADD COLUMN IF NOT EXISTS "tecnico_id" TEXT;
CREATE INDEX IF NOT EXISTS "comissoes_empresa_id_tecnico_id_idx" ON "comissoes" ("empresa_id", "tecnico_id");
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "comissao_equipe_desde" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
