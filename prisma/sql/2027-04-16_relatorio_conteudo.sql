-- TESTE DE CAMPO 05/12 (PR R4): o CONTEÚDO do relatório da atividade (o documento que o cliente recebe).
--
--   "atividades_os" (tabela existente) ganha colunas NOVAS, todas vazias:
--     - "acompanhante_nome", "acompanhante_funcao": quem acompanhou o serviço no local (o app grava; o escritório
--       preenche ou corrige na OS, aba Relatórios);
--     - "relatorio_conclusao", "relatorio_proximo_passo": a conclusão e o próximo passo, texto do escritório
--       (ex.: "orçamento será enviado até 20/12");
--     - "higienizacao_produto", "higienizacao_fabricante", "higienizacao_registro", "higienizacao_metodo": o produto
--       usado (com fabricante e registro) e o método, no relatório de higienização. Vazio: vale o padrão da empresa.
--     - "relatorio_texto", "relatorio_texto_por", "relatorio_texto_em": o texto do técnico CORRIGIDO pelo escritório
--       no "Conferir e enviar", com quem corrigiu e quando. O original ("observacao") não muda. Vazio: vale o original.
--
--   "atividade_equipamentos" (tabela existente) ganha:
--     - "situacao": FUNCIONANDO | COM_RESTRICAO | PARADO (texto, sem enum; vazio = não informada);
--     - "necessidade": o que o equipamento precisa (texto curto).
--     O app grava; o escritório preenche ou corrige na OS.
--
--   "tipos_os" (tabela existente) ganha:
--     - "modelo_relatorio": o modelo de seções do relatório do tipo (VISTORIA | HIGIENIZACAO; PREVENTIVA, CORRETIVA e
--       INSTALACAO ficam reservados para depois). Vazio = relatório padrão. Escolhido em Configurações › Impressão da OS.
--
--   "configuracoes" (tabela existente) ganha:
--     - "relatorio_higienizacao": JSON { produto, fabricante, registro, metodo }, o padrão da empresa para o relatório
--       de higienização. Vazio = sem padrão.
--
--   "tipos_equipamento_custom" (tabela existente) ganha:
--     - "icone": o ícone escolhido para o tipo de equipamento (hiwall, cassete, pisoTeto, duto, janela, condensadora,
--       vrf, generico; lib/equipamento/icones.ts). Vazio = automático, pelo tipo base. Escolhido em
--       Configurações › Tipos de equipamento; aparece no relatório, no app e no escritório.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Só ADD COLUMN IF NOT EXISTS, todas anuláveis e sem padrão.
-- Nenhum UPDATE, nenhum DELETE, nenhum enum. Nenhum dado existente muda: as colunas novas nascem vazias.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-16_relatorio_conteudo.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "acompanhante_nome" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "acompanhante_funcao" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "relatorio_conclusao" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "relatorio_proximo_passo" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "higienizacao_produto" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "higienizacao_fabricante" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "higienizacao_registro" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "higienizacao_metodo" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "relatorio_texto" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "relatorio_texto_por" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "relatorio_texto_em" TIMESTAMP(3);

ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "situacao" TEXT;
ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "necessidade" TEXT;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "modelo_relatorio" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "relatorio_higienizacao" JSONB;

ALTER TABLE "tipos_equipamento_custom" ADD COLUMN IF NOT EXISTS "icone" TEXT;

COMMIT;
