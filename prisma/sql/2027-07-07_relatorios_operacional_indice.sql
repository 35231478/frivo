-- Relatórios do Operacional: o índice das atividades concluídas por data.
--
-- Só aditivo e idempotente: cria um índice. Não toca em tabela nem dado existente; pode rodar de novo (IF NOT EXISTS).
-- Sem este SQL, os relatórios funcionam igual, só mais devagar em empresa com muitas atividades: com 90 mil, a aba
-- Colaboradores nos últimos 7 dias passa de 0,30 s para 0,03 s com o índice.

CREATE INDEX IF NOT EXISTS "atividades_os_empresa_id_concluida_em_idx" ON "atividades_os"("empresa_id", "concluida_em");
