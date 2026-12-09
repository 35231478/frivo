-- FICHA DA OS, parte 5b: o perfil pronto ADMINISTRATIVO (proposta, seção 3.9) — quem confere e fatura a OS concluída.
--
--   ENUM "TipoPerfilAcesso": valor NOVO 'ADMINISTRATIVO', no fim. Nenhum perfil existente muda de tipo.
--   Com ele, Equipes › Perfis oferece o tipo "Administrativo", que carrega as permissões do perfil pronto
--   (lib/permissoes.ts › PRESETS.ADMINISTRATIVO), e as empresas NOVAS já nascem com o perfil "Administrativo".
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD VALUE IF NOT EXISTS. Nenhuma tabela muda, nenhum UPDATE,
-- nenhum dado. Não usa `prisma migrate`.
--
-- O perfil nas empresas que JÁ EXISTEM não entra aqui: fica em prisma/sql/2027-05-15_perfil_administrativo_empresas.sql,
-- que só roda à mão, depois deste, se o Edione quiser.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-15_perfil_administrativo.sql

BEGIN;

-- PostgreSQL 12+: acrescentar valor de enum dentro da transação é permitido (o valor só não é usado aqui)
ALTER TYPE "TipoPerfilAcesso" ADD VALUE IF NOT EXISTS 'ADMINISTRATIVO';

COMMIT;
