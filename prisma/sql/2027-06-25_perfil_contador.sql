-- Acesso e contador, PR 3: o perfil pronto CONTADOR, somente leitura do financeiro e do fiscal.
--
--   ENUM "TipoPerfilAcesso": valor NOVO 'CONTADOR', no fim. Nenhum perfil existente muda de tipo.
--   Com ele, Configurações › Perfis de acesso oferece o tipo "Contador", que carrega as permissões do perfil pronto
--   (lib/permissoes.ts › PRESETS.CONTADOR). Quem tem um perfil desse tipo só consulta: o servidor recusa qualquer
--   gravação (lib/acesso/somente-leitura.ts), e as permissões nunca passam das do perfil pronto.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS. Nenhuma tabela muda, nenhum UPDATE,
-- nenhum INSERT: nenhuma empresa ganha perfil novo por causa deste script. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-25_perfil_contador.sql

BEGIN;

-- PostgreSQL 12+: acrescentar valor de enum dentro da transação é permitido (o valor só não é usado aqui)
ALTER TYPE "TipoPerfilAcesso" ADD VALUE IF NOT EXISTS 'CONTADOR';

COMMIT;
