-- PORTAL DO CLIENTE, HISTÓRICO DO ACESSO (#607, Parte 2, item e; Parte 3). Proposta aprovada em
-- docs/portal-cliente/painel-proposta.md: cada ação no acesso guarda quem fez e quando.
--
--   "acessos_portal_eventos"   uma linha por ação: liberou, convidou, criou a senha, inativou, reativou, bloqueou,
--                              desbloqueou, trocou os locais, o papel, as permissões, o limite ou a autogestão.
--                              "contato_id" e os nomes ficam sem FK: o histórico continua legível se o contato sair.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a FK guardada por conname.
-- Nenhum INSERT, nenhum UPDATE: a tabela nasce vazia e o histórico começa a partir daqui. Não usa `prisma migrate`.
-- Sem a tabela, os acessos continuam funcionando (só o histórico fica sem a linha).
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-07-15_acessos_portal_eventos.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "acessos_portal_eventos" (
  "id" TEXT NOT NULL,
  "empresa_id" TEXT NOT NULL,
  "cliente_id" TEXT NOT NULL,
  "contato_id" TEXT,
  "contato_nome" TEXT,
  "acao" TEXT NOT NULL,
  "detalhe" TEXT,
  "usuario_id" TEXT,
  "por_contato_id" TEXT,
  "por_nome" TEXT,
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "acessos_portal_eventos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "acessos_portal_eventos_cliente_id_criado_em_idx" ON "acessos_portal_eventos" ("cliente_id", "criado_em");
CREATE INDEX IF NOT EXISTS "acessos_portal_eventos_empresa_id_idx" ON "acessos_portal_eventos" ("empresa_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'acessos_portal_eventos_cliente_id_fkey' AND conrelid = '"acessos_portal_eventos"'::regclass) THEN
    ALTER TABLE "acessos_portal_eventos" ADD CONSTRAINT "acessos_portal_eventos_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
