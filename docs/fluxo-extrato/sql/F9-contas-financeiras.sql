-- RASCUNHO (fase 1, docs/fluxo-extrato/proposta.md, Parte 6). A CONFIRMAR pelos prints das contas financeiras
-- do Conta Azul (tipos de conta). Não rodar daqui: no PR F9 vira prisma/sql/AAAA-MM-DD_contas_financeiras_tipo.sql.
--
-- O que entra (ADITIVO): "contas_bancarias"."tipo", TEXTO opcional, sem enum, com a lista de tipos do Conta Azul
-- conferida por CHECK (a lista sai dos prints). As contas de hoje ficam vazias: a tela mostra "Conta corrente"
-- para quem está vazio, sem UPDATE.

BEGIN;

ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
-- CHECK ("tipo" IS NULL OR "tipo" IN (...)): a lista vem dos prints; guardado por conrelid como nos outros.

COMMIT;
