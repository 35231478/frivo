-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL: "Aprovar despesas de campo" nos perfis de Supervisor que JÁ existem
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mudar perfil de empresa em uso é decisão do Edione.
--
-- Empresas novas já nascem com a permissão. O caminho pela tela: Configurações › Perfis de acesso › Supervisor ›
-- "Aprovar despesas de campo". Ela abre as despesas de campo (ver, aprovar e recusar) sem o resto do financeiro.
--
-- Aditivo e idempotente: só acrescenta a chave onde ela falta; quem já tem a chave (ligada ou desligada pela
-- empresa) fica como está. Só o perfil do tipo SUPERVISOR que gerencia a equipe; os demais perfis não mudam.
-- Vale na próxima tela aberta, sem precisar sair e entrar.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes"::jsonb, '{equipes,aprovarDespesas}', 'true'::jsonb, true)
WHERE "tipo" = 'SUPERVISOR'
  AND jsonb_typeof("permissoes"::jsonb) = 'object'
  AND jsonb_typeof("permissoes"::jsonb -> 'equipes') = 'object'
  AND ("permissoes"::jsonb -> 'equipes' ->> 'gerenciar') = 'true'
  AND NOT (("permissoes"::jsonb -> 'equipes') ? 'aprovarDespesas');

COMMIT;

-- Conferir:
-- SELECT nome, tipo, permissoes->'equipes' FROM perfis_acesso WHERE tipo = 'SUPERVISOR' ORDER BY nome;
