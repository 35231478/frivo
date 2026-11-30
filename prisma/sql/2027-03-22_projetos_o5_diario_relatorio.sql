-- PROJETOS / OBRAS — O-5 (PR A): o diário de obra e o relatório geral da obra para o cliente.
--
--   "projetos" (2 colunas novas):
--     - "relatorio_token": o segredo do link público do relatório geral (vazio até o primeiro envio; único);
--     - "relatorio_financeiro": se o relatório mostra as medições e o que foi recebido (padrão: não).
--   "projeto_diario_notas" (tabela nova): a anotação do escritório num dia do diário (clima, visita do cliente,
--   observação), uma por obra e dia. O resto do diário vem das atividades das OS da obra (nada novo no banco).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): colunas novas (uma opcional e uma
-- com padrão), uma tabela nova, índices e uma chave estrangeira com os nomes que o Prisma gera (ON DELETE CASCADE: apagar
-- a obra leva as anotações). A obra que já existe fica sem link e sem as medições no relatório: nada muda nela. Nenhuma
-- linha existente é alterada; nenhum perfil é tocado. Não cria enum. Não usa `prisma migrate`.
--
-- Depende de prisma/sql/2027-03-12_projetos_o1.sql (a tabela "projetos").
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-22_projetos_o5_diario_relatorio.sql

BEGIN;

ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "relatorio_token" TEXT;
ALTER TABLE "projetos" ADD COLUMN IF NOT EXISTS "relatorio_financeiro" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "projetos_relatorio_token_key" ON "projetos"("relatorio_token");

CREATE TABLE IF NOT EXISTS "projeto_diario_notas" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "clima" TEXT,
    "visita_cliente" TEXT,
    "observacao" TEXT,
    "atualizado_por_id" TEXT,
    "atualizado_por_nome" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projeto_diario_notas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "projeto_diario_notas_empresa_id_idx" ON "projeto_diario_notas"("empresa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projeto_diario_notas_projeto_id_dia_key" ON "projeto_diario_notas"("projeto_id", "dia");

-- Chave estrangeira (só é criada se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projeto_diario_notas_projeto_id_fkey' AND conrelid = to_regclass('"projeto_diario_notas"')) THEN
    ALTER TABLE "projeto_diario_notas" ADD CONSTRAINT "projeto_diario_notas_projeto_id_fkey"
      FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
