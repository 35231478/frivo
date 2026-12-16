-- Integração bancária: o último aviso do banco e o último erro, para a tela mostrar a situação de cada conta.
-- Aditivo e idempotente (pode rodar mais de uma vez). Rodar ANTES do merge, no banco da DATABASE_URL de produção.
-- Rodar DEPOIS de 2027-05-12_contas_bancarias_cadastro.sql.
--
-- "integracoes_inter", quatro colunas novas, todas vazias:
--  - "ultimo_aviso_em" e "ultimo_aviso_texto": quando o banco avisou um pagamento (webhook) e o que foi;
--  - "ultimo_erro" e "ultimo_erro_em": a última falha ao falar com o banco, com a causa (some no próximo sucesso).
-- Nenhuma linha existente muda.

BEGIN;

ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "ultimo_aviso_em" TIMESTAMP(3);
ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "ultimo_aviso_texto" TEXT;
ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "ultimo_erro" TEXT;
ALTER TABLE "integracoes_inter" ADD COLUMN IF NOT EXISTS "ultimo_erro_em" TIMESTAMP(3);

COMMIT;

-- Conferência (só leitura): as quatro colunas existem e estão vazias logo depois de rodar.
-- SELECT count(*) AS integracoes, count("ultimo_aviso_em") AS com_aviso, count("ultimo_erro") AS com_erro FROM "integracoes_inter";
