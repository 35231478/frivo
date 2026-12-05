-- TESTE DE CAMPO 05/12 (PR R5): a pendência "Orçamento a fazer".
--
--   Colunas NOVAS (as linhas que já existem ficam no padrão; nenhuma é reescrita):
--     - "tipos_os"."pedir_orcamento" (anulável): "Ao concluir, pedir orçamento". Vazio = o padrão do tipo, decidido pela
--       regra (lib/orcamentos/pendencia › pedeOrcamento): pede quando o tipo NÃO exige equipamento (vistoria, visita
--       técnica). Por isso nenhum tipo existente precisa ser atualizado.
--     - "configuracoes"."orcamento_pendencia_dias" (padrão 2): o prazo da pendência, em dias úteis.
--     - "atividades_os"."precisa_orcamento" (padrão false), "precisa_orcamento_obs" e "precisa_orcamento_em": o
--       "Precisa de orçamento" que o técnico marca no app (o botão é da sessão do App).
--     - "orcamentos"."os_origem_id" (anulável, FK SET NULL): a OS de onde o orçamento nasceu (a vistoria).
--
--   Tabela NOVA: "os_pendencias_orcamento" (nasce vazia). Uma linha por OS ("ordem_servico_id" único). Apagar a OS
--   apaga a linha (CASCADE); apagar a atividade, o orçamento ou o usuário só limpa o campo (SET NULL).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS e as chaves
-- estrangeiras só se ainda não existem. Nenhum UPDATE, nenhum DELETE, nenhum enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-17_orcamento_pendencia.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "pedir_orcamento" BOOLEAN;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "orcamento_pendencia_dias" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento_obs" TEXT;
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "precisa_orcamento_em" TIMESTAMP(3);

ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "os_origem_id" TEXT;
CREATE INDEX IF NOT EXISTS "orcamentos_os_origem_id_idx" ON "orcamentos"("os_origem_id");

CREATE TABLE IF NOT EXISTS "os_pendencias_orcamento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "atividade_id" TEXT,
    "prazo_em" TIMESTAMP(3) NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'ABERTA',
    "orcamento_id" TEXT,
    "resolvida_em" TIMESTAMP(3),
    "dispensada_por_id" TEXT,
    "dispensa_motivo" TEXT,
    "aviso_em" TIMESTAMP(3),
    "aviso_vencida_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "os_pendencias_orcamento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "os_pendencias_orcamento_ordem_servico_id_key" ON "os_pendencias_orcamento"("ordem_servico_id");
CREATE INDEX IF NOT EXISTS "os_pendencias_orcamento_empresa_id_situacao_prazo_em_idx" ON "os_pendencias_orcamento"("empresa_id", "situacao", "prazo_em");
CREATE INDEX IF NOT EXISTS "os_pendencias_orcamento_atividade_id_idx" ON "os_pendencias_orcamento"("atividade_id");
CREATE INDEX IF NOT EXISTS "os_pendencias_orcamento_orcamento_id_idx" ON "os_pendencias_orcamento"("orcamento_id");
CREATE INDEX IF NOT EXISTS "os_pendencias_orcamento_dispensada_por_id_idx" ON "os_pendencias_orcamento"("dispensada_por_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_os_origem_id_fkey' AND conrelid = to_regclass('"orcamentos"')) THEN
    ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_os_origem_id_fkey"
      FOREIGN KEY ("os_origem_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_pendencias_orcamento_ordem_servico_id_fkey' AND conrelid = to_regclass('"os_pendencias_orcamento"')) THEN
    ALTER TABLE "os_pendencias_orcamento" ADD CONSTRAINT "os_pendencias_orcamento_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_pendencias_orcamento_atividade_id_fkey' AND conrelid = to_regclass('"os_pendencias_orcamento"')) THEN
    ALTER TABLE "os_pendencias_orcamento" ADD CONSTRAINT "os_pendencias_orcamento_atividade_id_fkey"
      FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_pendencias_orcamento_orcamento_id_fkey' AND conrelid = to_regclass('"os_pendencias_orcamento"')) THEN
    ALTER TABLE "os_pendencias_orcamento" ADD CONSTRAINT "os_pendencias_orcamento_orcamento_id_fkey"
      FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_pendencias_orcamento_dispensada_por_id_fkey' AND conrelid = to_regclass('"os_pendencias_orcamento"')) THEN
    ALTER TABLE "os_pendencias_orcamento" ADD CONSTRAINT "os_pendencias_orcamento_dispensada_por_id_fkey"
      FOREIGN KEY ("dispensada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
