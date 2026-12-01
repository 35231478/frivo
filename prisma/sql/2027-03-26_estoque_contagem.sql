-- ESTOQUE — CONTAGEM pelo celular, às cegas, com conferência (ESTOQUE-CONTAGEM, parte 1).
--
--   "contagens_estoque" (tabela nova): a contagem — número por empresa, local (almoxarifado ou veículo), categoria
--   opcional, quem conta, situação ("ABERTA" | "CONFERENCIA" | "APROVADA" | "CANCELADA"), quem abriu, concluiu,
--   aprovou ou cancelou e quando. Apagar a empresa leva as contagens (CASCADE); o usuário que conta não pode ser
--   apagado enquanto tiver contagem (RESTRICT — usuários são só inativados).
--   "contagem_estoque_itens" (tabela nova): um produto por linha da contagem — o contado, o saldo do sistema no momento
--   da contagem (quem conta não vê), o custo, se foi incluído por quem conta, a situação ("PENDENTE" | "RECONTAR" |
--   "APROVADO"), quem contou, quem aprovou e o ajuste lançado no razão. Apagar a contagem leva os itens (CASCADE); o
--   produto não pode ser apagado com item de contagem (RESTRICT, como o razão).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez, sem erro e sem efeito repetido): duas tabelas novas, índices e
-- chaves estrangeiras com os nomes que o Prisma gera. Nenhuma coluna nova em tabela existente. Nenhuma linha existente é
-- alterada; nenhum perfil é tocado (as permissões novas Estoque › Contar e Estoque › Aprovar contagem nascem desligadas
-- nos perfis gravados; o administrador tem sempre). Não cria enum. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-26_estoque_contagem.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "contagens_estoque" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "local_tipo" TEXT NOT NULL DEFAULT 'ALMOXARIFADO',
    "veiculo_id" TEXT,
    "categoria_produto_id" TEXT,
    "responsavel_id" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'ABERTA',
    "observacao" TEXT,
    "criado_por_id" TEXT,
    "iniciada_em" TIMESTAMP(3),
    "concluida_em" TIMESTAMP(3),
    "aprovada_em" TIMESTAMP(3),
    "aprovado_por_id" TEXT,
    "cancelada_em" TIMESTAMP(3),
    "cancelado_por_id" TEXT,
    "cancelamento_motivo" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contagens_estoque_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "contagem_estoque_itens" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "contagem_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "quantidade" DECIMAL(12,3),
    "saldo_sistema" DECIMAL(12,3),
    "custo_unitario" DECIMAL(14,4),
    "incluido" BOOLEAN NOT NULL DEFAULT false,
    "situacao" TEXT NOT NULL DEFAULT 'PENDENTE',
    "recontagens" INTEGER NOT NULL DEFAULT 0,
    "contado_em" TIMESTAMP(3),
    "contado_por_id" TEXT,
    "aprovado_em" TIMESTAMP(3),
    "aprovado_por_id" TEXT,
    "movimentacao_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contagem_estoque_itens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "contagens_estoque_empresa_id_situacao_idx" ON "contagens_estoque"("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "contagens_estoque_responsavel_id_situacao_idx" ON "contagens_estoque"("responsavel_id", "situacao");
CREATE UNIQUE INDEX IF NOT EXISTS "contagens_estoque_empresa_id_numero_key" ON "contagens_estoque"("empresa_id", "numero");
CREATE INDEX IF NOT EXISTS "contagem_estoque_itens_empresa_id_produto_id_idx" ON "contagem_estoque_itens"("empresa_id", "produto_id");
CREATE UNIQUE INDEX IF NOT EXISTS "contagem_estoque_itens_contagem_id_produto_id_key" ON "contagem_estoque_itens"("contagem_id", "produto_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contagens_estoque_empresa_id_fkey' AND conrelid = to_regclass('"contagens_estoque"')
  ) THEN
    ALTER TABLE "contagens_estoque" ADD CONSTRAINT "contagens_estoque_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contagens_estoque_responsavel_id_fkey' AND conrelid = to_regclass('"contagens_estoque"')
  ) THEN
    ALTER TABLE "contagens_estoque" ADD CONSTRAINT "contagens_estoque_responsavel_id_fkey"
      FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contagem_estoque_itens_contagem_id_fkey' AND conrelid = to_regclass('"contagem_estoque_itens"')
  ) THEN
    ALTER TABLE "contagem_estoque_itens" ADD CONSTRAINT "contagem_estoque_itens_contagem_id_fkey"
      FOREIGN KEY ("contagem_id") REFERENCES "contagens_estoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contagem_estoque_itens_produto_id_fkey' AND conrelid = to_regclass('"contagem_estoque_itens"')
  ) THEN
    ALTER TABLE "contagem_estoque_itens" ADD CONSTRAINT "contagem_estoque_itens_produto_id_fkey"
      FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
