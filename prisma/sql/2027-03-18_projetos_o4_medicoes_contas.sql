-- PROJETOS / OBRAS — O-4 (PR C): a medição aprovada vira conta a receber do sistema.
--
--   1. "contas_receber" (1 coluna opcional e 1 com padrão):
--      - "projeto_medicao_id" — a medição da obra que gerou a conta (materiais e serviços: duas contas da mesma medição);
--      - "projeto_retencao" (padrão false) — a conta é a liberação da retenção contratual da obra.
--      A conta que já existe fica sem medição e não é retenção: nada muda nela.
--   2. "projetos" (1 coluna com padrão): "medicao_dias_alerta" (padrão 7) — Pendências avisa a medição enviada sem aprovação
--      há mais que estes dias.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): colunas novas (as NOT NULL têm
-- padrão), um índice e uma chave estrangeira com os nomes que o Prisma gera. Nada existente é removido nem alterado;
-- nenhuma linha muda além do padrão das colunas novas; nenhum perfil é tocado. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-16_projetos_o4_recebimento.sql e de prisma/sql/2027-03-17_projetos_o4_medicoes.sql.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-18_projetos_o4_medicoes_contas.sql

BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "projeto_medicao_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "projeto_retencao" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "medicao_dias_alerta" INTEGER NOT NULL DEFAULT 7;

CREATE INDEX IF NOT EXISTS "contas_receber_projeto_medicao_id_idx" ON "contas_receber"("projeto_medicao_id");

-- Chave estrangeira (só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_receber_projeto_medicao_id_fkey' AND conrelid = to_regclass('"contas_receber"')) THEN
    ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_projeto_medicao_id_fkey"
      FOREIGN KEY ("projeto_medicao_id") REFERENCES "projeto_medicoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
