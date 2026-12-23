-- Relatórios do Operacional › Formulários e Pontuação: os índices das respostas por data.
--
-- Só aditivo e idempotente: cria dois índices. Não toca em tabela nem dado existente; pode rodar de novo (IF NOT EXISTS).
-- Sem este SQL, as abas funcionam igual, só mais devagar em empresa com muitas respostas.

CREATE INDEX IF NOT EXISTS "respostas_formulario_equipamento_empresa_id_respondido_em_idx" ON "respostas_formulario_equipamento"("empresa_id", "respondido_em");
CREATE INDEX IF NOT EXISTS "checklist_respostas_empresa_id_respondido_em_idx" ON "checklist_respostas"("empresa_id", "respondido_em");
