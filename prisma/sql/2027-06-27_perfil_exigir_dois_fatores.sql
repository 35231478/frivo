-- Acesso e contador, PR 2: o perfil de acesso pode exigir a verificação em duas etapas (2FA), e o administrador zera
-- o 2FA de quem perdeu o celular (com o registro de quem zerou e quando).
--
--   "perfis_acesso"."exigir_dois_fatores"  ligado: quem tem o perfil só usa o sistema com o 2FA ligado (quem ainda não
--                                          ligou vai para a tela de ativação no próximo pedido).
--   "usuarios"."dois_fatores_zerado_em"     o administrador zerou o 2FA de quem perdeu o celular: quando
--   "usuarios"."dois_fatores_zerado_por_id" e quem zerou (o id do usuário). Ficam nulas para todo mundo.
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS (padrão false; as de usuarios, nulas). Nenhum INSERT, nenhum
-- UPDATE: nenhum perfil passa a exigir 2FA por causa deste script; o administrador liga em Configurações > Perfis de
-- acesso. Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-27_perfil_exigir_dois_fatores.sql

BEGIN;

ALTER TABLE "perfis_acesso" ADD COLUMN IF NOT EXISTS "exigir_dois_fatores" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "dois_fatores_zerado_em" TIMESTAMP(3);
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "dois_fatores_zerado_por_id" TEXT;

COMMIT;
