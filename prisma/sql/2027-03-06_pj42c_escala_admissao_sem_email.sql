-- ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- PJ4.2 PR C — a jornada em ESCALA e a admissão SEM E-MAIL confirmada pelo RH.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Passo a passo: docs/pronto-pra-janeiro-4.md.
--
--  - tecnicos.jornada_escala (TEXT): a jornada em escala, em texto livre ("12x36, das 07:00 às 19:00"). NULA = como
--    sempre (as faixas por dia da semana). Vai para o contrato como escrita; nunca entra em conta de hora.
--  - admissoes.sem_email_confirmado_em / sem_email_confirmado_por_id: o candidato marcou "Não tenho e-mail" e o RH
--    confirmou no painel da admissão (quando e quem). NULAS = nada confirmado (quem tem e-mail segue com o código).
--
-- Nenhuma linha que já existe muda. Nada é apagado. Nenhum perfil de acesso nem configuração é alterado.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "jornada_escala" TEXT;

ALTER TABLE "admissoes" ADD COLUMN IF NOT EXISTS "sem_email_confirmado_em" TIMESTAMP(3);
ALTER TABLE "admissoes" ADD COLUMN IF NOT EXISTS "sem_email_confirmado_por_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admissoes_sem_email_confirmado_por_id_fkey' AND conrelid = '"admissoes"'::regclass) THEN
    ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_sem_email_confirmado_por_id_fkey"
      FOREIGN KEY ("sem_email_confirmado_por_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
