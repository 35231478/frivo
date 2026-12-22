-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- CONCILIAÇÃO PR5 (21/12) — a permissão "Financeiro › Conciliar extrato" para quem já concilia hoje.
-- ALTERAÇÃO DE DADO (UPDATE em "perfis_acesso"), aprovada pelo Edione em 21/12.
--
-- Antes deste PR, conciliar (importar o extrato, conciliar, arquivar, desfazer, configurar a conciliação) era de
-- quem tem "Financeiro › Fluxo de caixa". O PR cria a permissão própria "conciliar" e as rotas passam a pedir as
-- duas. Para ninguém perder o que faz hoje, este arquivo liga "conciliar" em TODO perfil de acesso (de todas as
-- empresas, ativo ou não) que tem "fluxoCaixa" ligado. Nada mais muda:
--  - só a chave "financeiro"."conciliar" do JSON "permissoes" (jsonb_set); as outras chaves ficam como estão;
--  - perfil sem fluxo de caixa não ganha nada; perfil que já tem "conciliar" não é tocado;
--  - "atualizado_em" não muda; nenhum usuário muda de perfil; nada é criado nem apagado;
--  - administradores (papel ADMIN) já podem tudo e não dependem do perfil.
-- Quem está logado ganha a permissão na próxima tela (o acesso é relido do cadastro a cada requisição).
--
-- Idempotente: rodar de novo não muda nada (o WHERE pula quem já tem "conciliar").
--
-- Rodar ANTES do merge (sem ele, quem tem só o fluxo de caixa passa a ver a conciliação sem poder conciliar):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-26_permissao_conciliar.sql
--
-- O psql mostra:
--   1) a conferência ANTES, uma linha por empresa: quantos perfis ganham "Conciliar", quantos já têm e o total;
--   2) "UPDATE n": n é a soma da coluna "ganham" da conferência antes;
--   3) a conferência DEPOIS: "ganham" = 0 em todas as empresas e "já têm" somou o que ganhou.
--
-- Para desfazer (tira "conciliar" de TODOS os perfis, inclusive os que alguém marcar à mão depois):
--   UPDATE "perfis_acesso" SET "permissoes" = "permissoes" #- '{financeiro,conciliar}' WHERE "permissoes" ? 'financeiro';

BEGIN;

-- 1) Conferência ANTES: por empresa, quantos perfis ganham a permissão
SELECT e."nome" AS "empresa",
       count(*) FILTER (WHERE p."permissoes"->'financeiro'->>'fluxoCaixa' = 'true'
                          AND coalesce(p."permissoes"->'financeiro'->>'conciliar', '') <> 'true') AS "ganham Conciliar",
       count(*) FILTER (WHERE p."permissoes"->'financeiro'->>'conciliar' = 'true') AS "já têm Conciliar",
       count(*) AS "perfis da empresa"
FROM "perfis_acesso" p
JOIN "empresas" e ON e."id" = p."empresa_id"
GROUP BY e."id", e."nome"
ORDER BY e."nome", e."id";

-- 2) A permissão para quem tem o fluxo de caixa
UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes", '{financeiro,conciliar}', 'true'::jsonb, true)
WHERE "permissoes"->'financeiro'->>'fluxoCaixa' = 'true'
  AND coalesce("permissoes"->'financeiro'->>'conciliar', '') <> 'true';

-- 3) Conferência DEPOIS: "ganham Conciliar" tem de ser 0 em todas as empresas
SELECT e."nome" AS "empresa",
       count(*) FILTER (WHERE p."permissoes"->'financeiro'->>'fluxoCaixa' = 'true'
                          AND coalesce(p."permissoes"->'financeiro'->>'conciliar', '') <> 'true') AS "ganham Conciliar",
       count(*) FILTER (WHERE p."permissoes"->'financeiro'->>'conciliar' = 'true') AS "já têm Conciliar",
       count(*) AS "perfis da empresa"
FROM "perfis_acesso" p
JOIN "empresas" e ON e."id" = p."empresa_id"
GROUP BY e."id", e."nome"
ORDER BY e."nome", e."id";

COMMIT;
