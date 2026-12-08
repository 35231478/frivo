-- AVISO DO "CHEGUEI" QUE NÃO SAIU: marcar como "Ciente" os que já existiam ANTES do código entrar (dado existente:
-- arquivo separado). NÃO APLICAR junto com 2027-05-04_aviso_chegada_ciente.sql: roda só se for decidido começar o
-- aviso na OS e nas Pendências apenas com os "Cheguei" novos.
--
-- Sem este arquivo, todo "Cheguei" antigo que não avisou o cliente (cliente sem e-mail para avisos de OS, e-mail da
-- empresa não configurado, falha no envio) aparece na OS e nas Pendências até alguém marcar "Ciente".
--
-- O que faz: preenche "aviso_ciente_em" com a hora em que rodar, SÓ nas linhas do "Cheguei" com aviso que não saiu,
-- registradas ANTES do corte, e só onde ainda está vazio. "aviso_ciente_por_id" fica vazio (marca do sistema).
-- Rodar de novo não muda nada. Nenhuma outra coluna, nenhuma outra tabela, nenhum DELETE.
--
-- O CORTE: troque '2027-05-04 00:00:00' pela data e hora (UTC) em que o código entrou, antes de rodar.
--
-- Conferência ANTES (quantos vão ser marcados, por empresa e motivo):
--   SELECT empresa_id, aviso_status, aviso_detalhe, count(*) FROM atividade_avisos
--    WHERE evento = 'CHEGOU' AND aviso_status IN ('SEM_DESTINO', 'INDISPONIVEL') AND aviso_ciente_em IS NULL
--      AND registrado_em < TIMESTAMP '2027-05-04 00:00:00'
--    GROUP BY 1, 2, 3 ORDER BY 1, 4 DESC;
--
-- Conferência DEPOIS (nenhum antigo vazio):
--   SELECT count(*) FROM atividade_avisos
--    WHERE evento = 'CHEGOU' AND aviso_status IN ('SEM_DESTINO', 'INDISPONIVEL') AND aviso_ciente_em IS NULL
--      AND registrado_em < TIMESTAMP '2027-05-04 00:00:00';
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-04_aviso_chegada_ciente_antigos.sql

BEGIN;

UPDATE "atividade_avisos"
   SET "aviso_ciente_em" = now()
 WHERE "evento" = 'CHEGOU'
   AND "aviso_status" IN ('SEM_DESTINO', 'INDISPONIVEL')
   AND "aviso_ciente_em" IS NULL
   AND "registrado_em" < TIMESTAMP '2027-05-04 00:00:00';

COMMIT;
