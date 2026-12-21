-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- REABRIR OS (19/12) — permissão nova "Ordens de serviço › Reabrir OS" (ordens.reabrir)
--
-- OPCIONAL. NÃO precisa para o merge nem para o sistema funcionar:
--   • o usuário com role ADMIN (administrador master) já reabre sem nada no banco;
--   • todo perfil SEM a chave fica SEM a permissão (o padrão seguro: só quem foi autorizado reabre).
-- Serve para os perfis do tipo ADMINISTRADOR que JÁ existem: o preset de Administrador já traz a
-- permissão, mas os perfis gravados antes não têm a chave. Também dá para marcar na tela
-- Configurações → Perfis de acesso. Quem já está logado só recebe a permissão depois de sair e entrar.
--
-- Aditivo e idempotente: só ACRESCENTA a chave onde ela falta; rodar de novo não muda nada; não mexe
-- em perfil de outro tipo nem em permissão que já esteja gravada (true ou false).
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes"::jsonb, '{ordens,reabrir}', 'true'::jsonb, true)
WHERE "tipo" = 'ADMINISTRADOR'
  AND jsonb_typeof("permissoes"::jsonb) = 'object'
  AND jsonb_typeof("permissoes"::jsonb -> 'ordens') = 'object'
  AND NOT (("permissoes"::jsonb -> 'ordens') ? 'reabrir');

COMMIT;

-- Conferir:
-- SELECT nome, tipo, permissoes->'ordens'->'reabrir' FROM perfis_acesso ORDER BY tipo, nome;
