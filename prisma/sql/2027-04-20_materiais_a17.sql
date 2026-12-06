-- SEGUNDA RODADA, ITEM 1 (A17): MATERIAIS NO ESCRITÓRIO.
--
--   Colunas NOVAS (as linhas que já existem ficam no padrão; nenhuma é reescrita):
--     - "servico_materiais_equipamento"."por" (anulável): "OS" = quantidade fixa por OS; "EQUIPAMENTO" ou vazio = por
--       equipamento atendido (o de sempre). As linhas que já existem continuam por equipamento.
--     - "produtos"."fabricante" e "produtos"."registro" (anuláveis): fabricante e registro (Anvisa/MAPA) do produto. O
--       relatório de higienização tira o "Produto usado" dos materiais lançados na OS que têm registro.
--     - "tipos_os"."materiais_ao_concluir" (anulável): "OBRIGATORIO", "OPCIONAL" ou "NAO_USA" (o passo Materiais do
--       Concluir no app). Vazio = OPCIONAL. Mesmo nome e mesmo padrão da sessão do App (ADD COLUMN IF NOT EXISTS: quem
--       rodar primeiro cria, o outro não faz nada).
--     - "ordens_servico"."materiais_conferidos_em" e "materiais_conferidos_por_id" (anuláveis): a conferência dos
--       materiais do campo pelo escritório (fila "Conferir materiais"). Nenhuma OS antiga é marcada.
--     - "configuracoes"."conferir_materiais" (padrão true): a fila "Conferir materiais" ligada.
--     - "configuracoes"."materiais_tolerancia_pct" (padrão 50): o destaque "fora do previsto" na fila, em %.
--     - "configuracoes"."controlar_estoque_veiculo" (padrão false): o saldo do veículo no app e o "Carregado". Desligado,
--       o app não mostra saldo nem aviso de estoque.
--
--   Tabela NOVA: "estoque_transferencias" (nasce vazia): o "Carregado" do "O que levar", do estoque da empresa para o
--   veículo. Não muda o saldo do produto (o material continua da empresa); só o saldo do veículo. Apagar a empresa ou o
--   produto apaga as linhas (CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se ainda não existem. Nenhum UPDATE, nenhum DELETE, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-20_materiais_a17.sql

BEGIN;

ALTER TABLE "servico_materiais_equipamento" ADD COLUMN IF NOT EXISTS "por" TEXT;

ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "fabricante" TEXT;
ALTER TABLE "produtos" ADD COLUMN IF NOT EXISTS "registro" TEXT;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "materiais_ao_concluir" TEXT;

ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "materiais_conferidos_em" TIMESTAMP(3);
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "materiais_conferidos_por_id" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conferir_materiais" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "materiais_tolerancia_pct" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "controlar_estoque_veiculo" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "estoque_transferencias" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "veiculo_id" TEXT NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "ordem_servico_id" TEXT,
    "atividade_id" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "estoque_transferencias_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "estoque_transferencias_empresa_id_veiculo_id_criado_em_idx" ON "estoque_transferencias"("empresa_id", "veiculo_id", "criado_em");
CREATE INDEX IF NOT EXISTS "estoque_transferencias_produto_id_idx" ON "estoque_transferencias"("produto_id");

DO $$ BEGIN
  -- a chave desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estoque_transferencias_empresa_id_fkey' AND conrelid = '"estoque_transferencias"'::regclass) THEN
    ALTER TABLE "estoque_transferencias" ADD CONSTRAINT "estoque_transferencias_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estoque_transferencias_produto_id_fkey' AND conrelid = '"estoque_transferencias"'::regclass) THEN
    ALTER TABLE "estoque_transferencias" ADD CONSTRAINT "estoque_transferencias_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
