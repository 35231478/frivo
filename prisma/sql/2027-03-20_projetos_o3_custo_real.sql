-- PROJETOS / OBRAS — O-3 (PR B): o custo real da obra — a conta a pagar ligada à obra.
--
--   "contas_pagar" (1 coluna opcional): "projeto_id" — a obra da conta (terceiros e outros no custo real da obra). A conta
--   que já existe fica sem obra: nada muda nela.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): uma coluna nova opcional, um índice
-- e uma chave estrangeira com os nomes que o Prisma gera (ON DELETE SET NULL: apagar a obra deixa a conta sem obra). Nada
-- existente é removido nem alterado; nenhuma linha muda; nenhum perfil é tocado. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (a tabela "projetos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-20_projetos_o3_custo_real.sql

BEGIN;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "projeto_id" TEXT;

CREATE INDEX IF NOT EXISTS "contas_pagar_projeto_id_idx" ON "contas_pagar"("projeto_id");

-- Chave estrangeira (só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contas_pagar_projeto_id_fkey' AND conrelid = to_regclass('"contas_pagar"')) THEN
    ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
