-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL: ocultar CPF, RG e documentos do colaborador nos perfis de Supervisor que JÁ existem
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mudar perfil de empresa em uso é decisão do
-- Edione. Antes, ver quem muda: prisma/sql/diagnostico/perfis-decisoes-22-12-quem-muda.sql (consulta 1).
--
-- Empresas novas já nascem com a marca. O caminho pela tela: Configurações › Perfis de acesso › Supervisor ›
-- "Ocultar CPF, RG e documentos".
--
-- Aditivo e idempotente: só acrescenta a chave onde ela falta; quem já tem a chave (ligada ou desligada pela
-- empresa) fica como está. Só o perfil do tipo SUPERVISOR; o administrador e os perfis próprios não mudam.
-- Vale na próxima tela aberta, sem precisar sair e entrar.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
BEGIN;

UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes"::jsonb, '{equipes,ocultarDadosPessoais}', 'true'::jsonb, true)
WHERE "tipo" = 'SUPERVISOR'
  AND jsonb_typeof("permissoes"::jsonb) = 'object'
  AND jsonb_typeof("permissoes"::jsonb -> 'equipes') = 'object'
  AND ("permissoes"::jsonb -> 'equipes' ->> 'gerenciar') = 'true'
  AND NOT (("permissoes"::jsonb -> 'equipes') ? 'ocultarDadosPessoais');

COMMIT;

-- Conferir:
-- SELECT nome, tipo, permissoes->'equipes' FROM perfis_acesso WHERE tipo = 'SUPERVISOR' ORDER BY nome;
