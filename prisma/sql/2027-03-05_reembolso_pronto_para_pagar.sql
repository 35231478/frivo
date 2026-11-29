-- ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- REEMBOLSO PRONTO PARA PAGAR — aprovação de despesa de campo com contexto + conta a pagar completa.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Passo a passo: docs/reembolso-pronto-para-pagar.md.
--
--  - configuracoes.reembolso_config (JSONB): a política das despesas (limite por categoria, exige OS, exige foto) e
--    QUANDO reembolsar (junto com o salário | dia da semana | a cada N dias | na aprovação). NULA = o padrão: sem
--    limites e junto com o salário no 5º dia útil — nada muda para quem não configurar.
--  - clientes.reembolsa_despesas / contratos.reembolsa_despesas: o cliente reembolsa as despesas de campo (só o
--    SINAL na aprovação: nada é faturado). Padrão false.
--  - tecnicos.pix_tipo, titular_nome, titular_documento: os dados de pagamento estruturados (banco, agência, conta,
--    tipo e chave PIX já existiam, da admissão).
--  - colaborador_pagamento_eventos: a TRILHA dos dados de pagamento (a chave sempre mascarada).
--  - despesas_campo: a conta do reembolso (grupo ou antecipada), a hora do lançamento no aparelho, a posição do app
--    na hora (só quando a empresa já rastreia) e a antecipação (quem, quando, por quê).
--  - contas_pagar: o tipo do reembolso (AGRUPADO | ANTECIPADO | AVULSO), o destino do pagamento (PIX/conta copiado
--    do colaborador), "dados de pagamento pendentes" e o identificador do pagamento no banco (para o futuro).
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhum perfil de acesso é alterado (a permissão nova
-- "Antecipar reembolso" nasce desligada para os perfis; o administrador sempre pode).
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "reembolso_config" JSONB;

ALTER TABLE "clientes"  ADD COLUMN IF NOT EXISTS "reembolsa_despesas" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "reembolsa_despesas" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "pix_tipo" TEXT;
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "titular_nome" TEXT;
ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "titular_documento" TEXT;

CREATE TABLE IF NOT EXISTS "colaborador_pagamento_eventos" (
  "id"          TEXT NOT NULL,
  "empresa_id"  TEXT NOT NULL,
  "tecnico_id"  TEXT NOT NULL,
  "usuario_id"  TEXT,
  "detalhes"    TEXT NOT NULL,
  "pix_trocado" BOOLEAN NOT NULL DEFAULT false,
  "criado_em"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "colaborador_pagamento_eventos_pkey" PRIMARY KEY ("id")
);
-- O nome é o que o Prisma gera (truncado por ele em 63 caracteres; o PostgreSQL truncaria diferente)
CREATE INDEX IF NOT EXISTS "colaborador_pagamento_eventos_empresa_id_tecnico_id_criado__idx"
  ON "colaborador_pagamento_eventos"("empresa_id", "tecnico_id", "criado_em");
DO $$ BEGIN
  ALTER TABLE "colaborador_pagamento_eventos" ADD CONSTRAINT "colaborador_pagamento_eventos_tecnico_id_fkey"
    FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "reembolso_conta_id" TEXT;
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "lancada_em" TIMESTAMP(3);
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "posicao_lat" DOUBLE PRECISION;
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "posicao_lng" DOUBLE PRECISION;
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "posicao_em" TIMESTAMP(3);
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "antecipada_em" TIMESTAMP(3);
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "antecipada_por_id" TEXT;
ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "antecipacao_motivo" TEXT;
CREATE INDEX IF NOT EXISTS "despesas_campo_reembolso_conta_id_idx" ON "despesas_campo"("reembolso_conta_id");
DO $$ BEGIN
  ALTER TABLE "despesas_campo" ADD CONSTRAINT "despesas_campo_reembolso_conta_id_fkey"
    FOREIGN KEY ("reembolso_conta_id") REFERENCES "contas_pagar"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "reembolso_tipo" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "pagamento_destino" JSONB;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "dados_pagamento_pendentes" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "pagamento_externo_id" TEXT;
