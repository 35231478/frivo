-- Fechamento do mês à mão (23/12/2026): quem fechou e quem reabriu cada mês do financeiro.
-- Só aditivo e idempotente: UMA tabela nova e um índice. Nenhuma tabela existente muda. Aplicar ANTES de publicar o código.
--
-- Regras (lib/financeiro/mes-fechado.ts):
--  - cada linha é um ato (FECHAR ou REABRIR), com quem fez e quando; nada é alterado nem apagado depois;
--  - o mês está fechado quando o ato mais recente é FECHAR. O pacote enviado ao contador depois do fim do mês também
--    fecha (pacotes_contador_envios), e o REABRIR posterior a ele reabre.
--
-- Atenção ao publicar: os meses que já foram para o contador passam a recusar lançamento, alteração e exclusão naquela
-- competência. Quem tem a permissão reabre em Financeiro › Fechamento do mês. A consulta mostra quais são:
--   SELECT "empresa_id", "competencia", max("criado_em") FROM "pacotes_contador_envios"
--   WHERE "situacao" IN ('ENVIADO', 'PARCIAL') GROUP BY 1, 2 ORDER BY 1, 2;

BEGIN;

CREATE TABLE IF NOT EXISTS "financeiro_fechamentos" (
  "id"           TEXT NOT NULL,
  "empresa_id"   TEXT NOT NULL,
  "competencia"  VARCHAR(7) NOT NULL,
  "acao"         TEXT NOT NULL,
  "motivo"       TEXT,
  "usuario_id"   TEXT,
  "usuario_nome" TEXT NOT NULL,
  "criado_em"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financeiro_fechamentos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financeiro_fechamentos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "financeiro_fechamentos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "financeiro_fechamentos_empresa_id_competencia_criado_em_idx" ON "financeiro_fechamentos"("empresa_id", "competencia", "criado_em");

COMMIT;
