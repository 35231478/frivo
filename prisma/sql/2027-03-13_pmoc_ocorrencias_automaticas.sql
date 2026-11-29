-- =====================================================================================================================
-- PMOC — OCORRÊNCIAS AUTOMÁTICAS (🔵 aditivo e idempotente)
--
-- O que o técnico registra em campo e as OS corretivas/chamados de equipamento coberto por plano vigente viram
-- ocorrência do plano sozinhos. A tabela "pmoc_ocorrencias" já tem os vínculos (ordem_servico_id, atividade_id,
-- checklist_resposta_id única, origem); aqui entram só duas colunas para a automação respeitar o escritório:
--
--   "vista_em" (opcional): quando o escritório mexeu na ocorrência automática pela 1ª vez. Até lá ela é "nova"
--      (a Alta/Crítica vai ao sino) e a automação ainda refaz o texto/foto ou a desfaz.
--   "situacao_manual" (padrão false): o escritório mudou a situação ou a resolução à mão — elas deixam de seguir a OS.
--
-- As linhas que já existem (todas registradas à mão) ficam como estão: a automação só toca as de origem APP ou OS.
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS. Pode rodar mais de uma vez. Sem enum, sem UPDATE. Não usa `prisma migrate`.
-- =====================================================================================================================

BEGIN;

ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "vista_em" TIMESTAMP(3);
ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "situacao_manual" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
