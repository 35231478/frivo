-- LEVA CAMPO 05/12 — T4 REGRAS do app do técnico.
--
--   Item 18 (OS simultâneas): "configuracoes" (tabela existente) ganha uma coluna NOVA, com padrão:
--     - "app_os_simultaneas": quantas OS o técnico pode ter em andamento ao mesmo tempo. Texto validado no código
--       (lib/tecnico/simultaneas): 'UMA' (uma por vez), 'MESMO_LOCAL' (mais de uma só no mesmo local de atendimento)
--       ou 'LIVRE' (sem restrição). As empresas que já existem ficam com 'MESMO_LOCAL' (o padrão pedido).
--
--   Item 23 (precisa de orçamento): colunas NOVAS, com padrão:
--     - "atividades_os"."precisa_orcamento": o técnico marcou no app que a OS precisa de orçamento (false = não).
--     - "atividades_os"."precisa_orcamento_obs": a observação curta opcional dele (nula = sem observação).
--     - "tipos_os"."pedir_orcamento_ao_concluir": o tipo de OS que gera o pedido de orçamento ao concluir (ex.:
--       Vistoria). As atividades e os tipos que já existem ficam com false.
--
--   Item 16 (material padrão por equipamento): tabela NOVA (nasce vazia = o app não sugere nada):
--     "servico_materiais_equipamento"  por serviço do catálogo, o produto e a quantidade POR EQUIPAMENTO que o app
--                                      sugere ao concluir a atividade sem material lançado; a faixa de capacidade
--                                      (BTU/h, inclusiva) é opcional (nula = qualquer capacidade). Tem "empresa_id".
--     Chaves estrangeiras só NA TABELA NOVA, apontando para empresas, servicos e produtos.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-12_app_regras_os_simultaneas_material_padrao.sql

BEGIN;

-- Item 18: OS simultâneas, por empresa
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_os_simultaneas" TEXT NOT NULL DEFAULT 'MESMO_LOCAL';

-- Item 23: precisa de orçamento (na atividade) e "Ao concluir, pedir orçamento" (no tipo de OS)
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento_obs" TEXT;
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "pedir_orcamento_ao_concluir" BOOLEAN NOT NULL DEFAULT false;

-- Item 16: material padrão por equipamento (sugestão do app ao concluir; a baixa é a do material lançado)
CREATE TABLE IF NOT EXISTS "servico_materiais_equipamento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "servico_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "capacidade_min_btuh" INTEGER,
    "capacidade_max_btuh" INTEGER,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servico_materiais_equipamento_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "servico_materiais_equipamento_empresa_id_servico_id_idx" ON "servico_materiais_equipamento"("empresa_id", "servico_id");
CREATE INDEX IF NOT EXISTS "servico_materiais_equipamento_produto_id_idx" ON "servico_materiais_equipamento"("produto_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'servico_materiais_equipamento_empresa_id_fkey' AND conrelid = to_regclass('servico_materiais_equipamento')) THEN
    ALTER TABLE "servico_materiais_equipamento" ADD CONSTRAINT "servico_materiais_equipamento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'servico_materiais_equipamento_servico_id_fkey' AND conrelid = to_regclass('servico_materiais_equipamento')) THEN
    ALTER TABLE "servico_materiais_equipamento" ADD CONSTRAINT "servico_materiais_equipamento_servico_id_fkey" FOREIGN KEY ("servico_id") REFERENCES "servicos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'servico_materiais_equipamento_produto_id_fkey' AND conrelid = to_regclass('servico_materiais_equipamento')) THEN
    ALTER TABLE "servico_materiais_equipamento" ADD CONSTRAINT "servico_materiais_equipamento_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
