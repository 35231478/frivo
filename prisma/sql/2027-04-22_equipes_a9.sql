-- SEGUNDA RODADA, ITEM 3 (A9): DUPLA E EQUIPES.
--
--   Tabelas NOVAS (nascem vazias):
--     - "atividade_equipes": as equipes escolhidas para a atividade (mais de uma). A atividade vai para todos os
--       membros de todas elas; a 1ª continua em "atividades_os"."equipe_id". As atividades que já existem não ganham
--       linha: continuam com a equipe de "equipe_id", como sempre.
--     - "atividade_presentes": quem estava na atividade, informado pelo app ("Quem está com você hoje?"). Só vale com
--       "atividades_os"."presentes_em" preenchido.
--     Apagar a atividade, a equipe ou o técnico apaga as linhas dele (CASCADE).
--
--   Colunas NOVAS (as linhas que já existem ficam no padrão; nenhuma é reescrita):
--     - "atividades_os"."presentes_em" e "presentes_por_id" (anuláveis): quando e por quem os presentes foram
--       informados. Vazio = não informado: todos os técnicos da atividade contam, como hoje. Nenhuma atividade antiga
--       é marcada.
--     - "configuracoes"."app_perguntar_presentes" (padrão true): o app pergunta "Quem está com você hoje?" nas
--       atividades com mais de um técnico.
--
--   Regra AMPLIADA (nenhuma linha muda):
--     - "comissao_regras_divisao_check" passa a aceitar também 'POR_HORAS' ("Pelas horas de cada um"). Os três
--       valores de antes continuam valendo, então toda regra que já existe passa na regra nova. A troca é feita
--       dentro da transação (sai a regra antiga e entra a ampliada), sem janela sem regra.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN/CREATE TABLE/INDEX IF NOT EXISTS, as chaves
-- estrangeiras só se ainda não existem e a regra da divisão recriada com a lista maior. Nenhum UPDATE, nenhum DELETE,
-- nenhum enum. Não usa `prisma migrate`.
--
-- Prévia (só leitura, antes de rodar): as divisões em uso, todas aceitas pela regra ampliada
--   SELECT "divisao", count(*) FROM "comissao_regras" GROUP BY 1;
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-22_equipes_a9.sql

BEGIN;

ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "presentes_em" TIMESTAMP(3);
ALTER TABLE "atividades_os" ADD COLUMN IF NOT EXISTS "presentes_por_id" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_perguntar_presentes" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "atividade_equipes" (
    "atividade_id" TEXT NOT NULL,
    "equipe_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "atividade_equipes_pkey" PRIMARY KEY ("atividade_id", "equipe_id")
);
CREATE INDEX IF NOT EXISTS "atividade_equipes_equipe_id_idx" ON "atividade_equipes"("equipe_id");

CREATE TABLE IF NOT EXISTS "atividade_presentes" (
    "atividade_id" TEXT NOT NULL,
    "tecnico_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "atividade_presentes_pkey" PRIMARY KEY ("atividade_id", "tecnico_id")
);
CREATE INDEX IF NOT EXISTS "atividade_presentes_tecnico_id_idx" ON "atividade_presentes"("tecnico_id");

DO $$ BEGIN
  -- a chave desta tabela (conrelid): outro schema com o mesmo nome de chave não conta
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividade_equipes_atividade_id_fkey' AND conrelid = '"atividade_equipes"'::regclass) THEN
    ALTER TABLE "atividade_equipes" ADD CONSTRAINT "atividade_equipes_atividade_id_fkey"
      FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividade_equipes_equipe_id_fkey' AND conrelid = '"atividade_equipes"'::regclass) THEN
    ALTER TABLE "atividade_equipes" ADD CONSTRAINT "atividade_equipes_equipe_id_fkey"
      FOREIGN KEY ("equipe_id") REFERENCES "equipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividade_presentes_atividade_id_fkey' AND conrelid = '"atividade_presentes"'::regclass) THEN
    ALTER TABLE "atividade_presentes" ADD CONSTRAINT "atividade_presentes_atividade_id_fkey"
      FOREIGN KEY ("atividade_id") REFERENCES "atividades_os"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atividade_presentes_tecnico_id_fkey' AND conrelid = '"atividade_presentes"'::regclass) THEN
    ALTER TABLE "atividade_presentes" ADD CONSTRAINT "atividade_presentes_tecnico_id_fkey"
      FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- A divisão "Pelas horas de cada um" (a lista de antes + 'POR_HORAS'; só onde a tabela já tem a coluna)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'comissao_regras' AND column_name = 'divisao') THEN
    ALTER TABLE "comissao_regras" DROP CONSTRAINT IF EXISTS "comissao_regras_divisao_check";
    ALTER TABLE "comissao_regras" ADD CONSTRAINT "comissao_regras_divisao_check" CHECK ("divisao" IN ('IGUAL', 'POR_EXECUTOR', 'POR_CARGO', 'POR_HORAS'));
  END IF;
END $$;

COMMIT;
