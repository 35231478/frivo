-- FRIVO IA, FASE 6: os níveis de autonomia por tipo de ação, por empresa (Configurações › Frivo IA). Entra:
--
--   tabela "ia_autonomia"  uma linha por empresa e tipo de ação que a empresa mudou:
--     "empresa_id"      (TEXT, FK empresas, cascata)
--     "tipo"            (TEXT)      gerar_os_pmoc, abrir_os, agendar_visita, renovar_contrato, criar_cobranca,
--                                   faturar_mes, lembrete_cobranca (lib/ia/autonomia.ts)
--     "nivel"           (INTEGER)   0 desligado, 1 só mostrar, 2 preparar e confirmar, 3 fazer e avisar
--     "atualizado_por"  (TEXT)      quem mudou por último (a rotina do nível 3 roda em nome desta pessoa)
--
-- Sem linha, vale o padrão: 2 (preparar e confirmar), o mesmo das Fases 5 e 6 sem este SQL. Enquanto a tabela não
-- existir, a tela mostra os níveis padrão e avisa que a gravação depende deste SQL; nada quebra.
--
-- A regra do Edione também fica no banco (CHECK): dinheiro, nota, boleto e mensagem ao cliente no máximo no nível 2;
-- o nível 3 só para gerar as OS do PMOC (o único tipo com rotina automática).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): só CREATE TABLE / INDEX IF NOT EXISTS e a constraint criada
-- uma vez. Nenhum INSERT, UPDATE ou DELETE; nenhum dado existente é lido ou alterado.
--
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-30_ia_autonomia.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "ia_autonomia" (
  "id"             TEXT         NOT NULL,
  "empresa_id"     TEXT         NOT NULL,
  "tipo"           TEXT         NOT NULL,
  "nivel"          INTEGER      NOT NULL,
  "atualizado_por" TEXT,
  "atualizado_em"  TIMESTAMP(3) NOT NULL,
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ia_autonomia_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ia_autonomia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ia_autonomia_empresa_id_tipo_key" ON "ia_autonomia" ("empresa_id", "tipo");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ia_autonomia_nivel_teto') THEN
    ALTER TABLE "ia_autonomia" ADD CONSTRAINT "ia_autonomia_nivel_teto" CHECK (
      "nivel" BETWEEN 0 AND 3 AND ("nivel" <= 2 OR "tipo" = 'gerar_os_pmoc')
    );
  END IF;
END $$;

COMMIT;
