-- =====================================================================================================================
-- PMOC — o arquivo ANTIGO do laudo da qualidade do ar na trilha (decisão A, depois do PR C) (🔵 aditivo e idempotente)
--
-- Roda DEPOIS de 2027-03-11_pmoc_c_laudo_trilha.sql (já aplicado em produção), que criou a trilha.
--
--   "laudos_qualidade_ar_historico" ganha cinco colunas, TODAS opcionais (sem padrão obrigatório): quando o arquivo do
--   laudo é trocado, a linha "TROCOU_ARQUIVO" guarda o arquivo que SAIU (nome, tipo, tamanho e a chave no
--   armazenamento; o conteúdo só quando ele estava no banco), para abrir pela trilha. As linhas que já existem ficam
--   como estão (colunas vazias): a troca gravada antes disto continua mostrando só o nome.
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS. Pode rodar mais de uma vez. Não usa `prisma migrate`. Sem enum, sem UPDATE.
-- =====================================================================================================================

BEGIN;

ALTER TABLE "laudos_qualidade_ar_historico" ADD COLUMN IF NOT EXISTS "arquivo_nome" TEXT;
ALTER TABLE "laudos_qualidade_ar_historico" ADD COLUMN IF NOT EXISTS "arquivo_tipo" TEXT;
ALTER TABLE "laudos_qualidade_ar_historico" ADD COLUMN IF NOT EXISTS "arquivo_tamanho" INTEGER;
ALTER TABLE "laudos_qualidade_ar_historico" ADD COLUMN IF NOT EXISTS "conteudo" TEXT;
ALTER TABLE "laudos_qualidade_ar_historico" ADD COLUMN IF NOT EXISTS "chave_arquivo" TEXT;

COMMIT;
