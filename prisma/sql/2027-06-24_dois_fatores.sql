-- Acesso e contador, PR 1: verificação em duas etapas (2FA) com aplicativo autenticador no login do sistema.
--
--   "usuarios"."totp_segredo"       o segredo do aplicativo, criptografado (AES-256-GCM, lib/crypto). Nulo: sem 2FA.
--   "usuarios"."totp_ativado_em"    quando a pessoa confirmou o primeiro código. Nulo com segredo: ativação começada e
--                                   não confirmada (o login ainda não pede o código).
--   "usuarios"."totp_ultimo_passo"  o último passo de 30 s aceito: o mesmo código não entra duas vezes.
--   "usuarios"."totp_recuperacao"   os códigos de recuperação ainda não usados (só o SHA-256 de cada um).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): ADD COLUMN IF NOT EXISTS, tudo nulo ou lista vazia. Nenhum
-- INSERT, nenhum UPDATE: ninguém passa a ter 2FA por causa deste script; cada pessoa liga em Meu perfil > Segurança.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_dois_fatores.sql

BEGIN;

ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "totp_segredo" TEXT;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "totp_ativado_em" TIMESTAMP(3);
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "totp_ultimo_passo" INTEGER;
ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "totp_recuperacao" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

COMMIT;
