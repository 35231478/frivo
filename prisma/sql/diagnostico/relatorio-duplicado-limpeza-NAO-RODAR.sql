-- LIMPEZA PROPOSTA (NÃO RODAR sem o OK do Edione). G4, teste de campo de 18/12.
-- Apaga o relatório da ATIVIDADE que sobrou nas OS de uma atividade só, onde o relatório GERAL (o que o portal, o
-- PMOC, o link de compartilhar e a impressão usam) existe. Só apaga o que ninguém usou: RASCUNHO, sem assinatura e
-- fora de medição. O relatório da atividade passa a mostrar o número do geral (lib/relatorio-server,
-- numeroDoRelatorioDaAtividade). O número apagado não volta a ser usado (a numeração só anda para frente).
-- Antes: rode prisma/sql/diagnostico/relatorio-duplicado-conclusao.sql e confira a lista.
BEGIN;

DELETE FROM relatorios_os ra
WHERE ra.escopo = 'ATIVIDADE'
  AND ra.status = 'RASCUNHO'
  AND ra.assinado_em IS NULL
  AND ra.medicao_id IS NULL
  AND EXISTS (SELECT 1 FROM relatorios_os rg WHERE rg.ordem_servico_id = ra.ordem_servico_id AND rg.escopo = 'GERAL')
  AND (SELECT count(*) FROM atividades_os a WHERE a.ordem_servico_id = ra.ordem_servico_id) = 1;

-- Confira o número de linhas apagadas antes de confirmar: COMMIT; (ou ROLLBACK; para desfazer)
