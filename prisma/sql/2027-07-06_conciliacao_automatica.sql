-- CONCILIAÇÃO AUTOMÁTICA, REGRAS COM CONDIÇÕES E LINHA REPETIDA (como no Conta Azul, auditoria de 23/12, lote 2).
--
-- O que entra (tudo ADITIVO: só colunas novas, com valor padrão ou nulas; nenhum UPDATE, nada muda no que já existe):
--   "conciliacao_preferencias": "conciliar_exata" e "conciliar_aproximada", as chaves de Conciliar sozinho ao importar.
--     Nascem DESLIGADAS: enquanto ninguém ligar, importar continua só mostrando o par.
--   "conciliacoes": "automatica" (o selo Automática) e "criou" (BAIXA ou LANCAMENTO: o que o Desfazer precisa devolver).
--   "conciliacao_automacoes": "nome", "ordem", "condicoes" (até 10, em JSON) e "conciliar" (a regra cria e concilia
--     sozinha; nasce desligada). A regra antiga continua valendo pelo "texto".
--   "extrato_itens": "arquivado_motivo" (REPETIDA: arquivada sozinha na importação).
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS e CHECK guardado por conrelid. Roda ANTES do merge, depois dos arquivos da
-- conciliação (2027-05-21_* e 2027-05-22_conciliacao_automacoes):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-06_conciliacao_automatica.sql

BEGIN;

ALTER TABLE "conciliacao_preferencias" ADD COLUMN IF NOT EXISTS "conciliar_exata" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "conciliacao_preferencias" ADD COLUMN IF NOT EXISTS "conciliar_aproximada" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "conciliacoes" ADD COLUMN IF NOT EXISTS "automatica" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "conciliacoes" ADD COLUMN IF NOT EXISTS "criou" TEXT;

ALTER TABLE "conciliacao_automacoes" ADD COLUMN IF NOT EXISTS "nome" TEXT;
ALTER TABLE "conciliacao_automacoes" ADD COLUMN IF NOT EXISTS "ordem" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "conciliacao_automacoes" ADD COLUMN IF NOT EXISTS "condicoes" JSONB;
ALTER TABLE "conciliacao_automacoes" ADD COLUMN IF NOT EXISTS "conciliar" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "extrato_itens" ADD COLUMN IF NOT EXISTS "arquivado_motivo" TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('"conciliacoes"') AND conname = 'conciliacoes_criou_check') THEN
        ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_criou_check" CHECK ("criou" IS NULL OR "criou" IN ('BAIXA', 'LANCAMENTO'));
    END IF;
END $$;

COMMIT;
