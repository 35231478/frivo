-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL: "Reabrir OS" nos perfis de Supervisor que JÁ existem
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mudar perfil de empresa em uso é decisão do
-- Edione. Antes, ver quem muda: prisma/sql/diagnostico/perfis-decisoes-22-12-quem-muda.sql (consulta 2).
--
-- Empresas novas já nascem com a permissão. O caminho pela tela: Configurações › Perfis de acesso › Supervisor ›
-- "Reabrir OS".
--
-- Aditivo e idempotente: só acrescenta a chave onde ela falta; quem já tem a chave (ligada ou desligada pela
-- empresa) fica como está. Só o perfil do tipo SUPERVISOR que já edita OS; os demais perfis não mudam.
-- Vale na próxima tela aberta, sem precisar sair e entrar.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes"::jsonb, '{ordens,reabrir}', 'true'::jsonb, true)
WHERE "tipo" = 'SUPERVISOR'
  AND jsonb_typeof("permissoes"::jsonb) = 'object'
  AND jsonb_typeof("permissoes"::jsonb -> 'ordens') = 'object'
  AND ("permissoes"::jsonb -> 'ordens' ->> 'editar') = 'true'
  AND NOT (("permissoes"::jsonb -> 'ordens') ? 'reabrir');

COMMIT;

-- Conferir:
-- SELECT nome, tipo, permissoes->'ordens' FROM perfis_acesso WHERE tipo = 'SUPERVISOR' ORDER BY nome;
