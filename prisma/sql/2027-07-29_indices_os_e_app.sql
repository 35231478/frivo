-- Velocidade da OS e do app do técnico: 3 índices novos. Pode aplicar antes ou depois de publicar o código.
--
-- relatorios_os (ordem_servico_id): a tela da OS, o envio do relatório e o app procuram o relatório pela OS. Sem o
-- índice, o banco lê os relatórios de todas as empresas a cada busca.
-- atividade_materiais (equipamento_id): a visita aberta no app procura o material já usado em cada equipamento.
-- despesas_campo (atividade_id): as Visitas da OS perguntam se a visita já tem despesa.
--
-- Só cria índice: nenhum dado existente muda. Pode rodar mais de uma vez.
CREATE INDEX IF NOT EXISTS "relatorios_os_ordem_servico_id_idx" ON "relatorios_os"("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "atividade_materiais_equipamento_id_idx" ON "atividade_materiais"("equipamento_id");
CREATE INDEX IF NOT EXISTS "despesas_campo_atividade_id_idx" ON "despesas_campo"("atividade_id");
